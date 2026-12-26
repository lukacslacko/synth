package com.lukacs.album

import android.content.Context
import android.net.Uri
import android.system.Os
import android.util.AtomicFile
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSpec
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InterruptedIOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

const val RATE = 44100L
private const val FRAME = 4L                    // bytes: 16 bits, left and right
private const val HEAD = 44L                    // the header of a WAV file

/** Where a track begins on the tape, in samples, and what to call it. */
class Track(val title: String, val from: Long, val style: String)

/**
 * An album as sound: a file of plain samples that fills up while it plays, and notes on which parts of it are there already.
 * The page renders it in bursts, the player reads it, and a player that is ahead of the page waits here.
 */
class Tape(private val dir: File) {
    val id: String = dir.name
    var recipe = ""; private set
    var title = ""; private set
    var frames = 0L; private set
    var tracks = listOf<Track>(); private set
    @Volatile var cover: ByteArray? = null; private set
    var used = 0L; private set

    private val lock = ReentrantLock()
    private val more = lock.newCondition()
    private val parts = ArrayList<LongArray>()  // from, to: in order, and never touching each other
    private val about = AtomicFile(File(dir, "about.json"))
    private val picture = File(dir, "cover.jpg")
    private val file by lazy { RandomAccessFile(File(dir, "samples"), "rw") }

    val known get() = frames > 0
    val bytes: Long get() = runCatching { Os.stat(File(dir, "samples").path).st_blocks * 512 }.getOrDefault(0)

    init {
        if (about.baseFile.exists()) runCatching {
            val o = JSONObject(about.readFully().decodeToString())
            describe(o); used = o.getLong("used")
            val p = o.getJSONArray("parts"); for (i in 0 until p.length() step 2) parts += longArrayOf(p.getLong(i), p.getLong(i + 1))
            if (picture.exists()) cover = picture.readBytes()
        }
    }

    fun describe(o: JSONObject) {
        recipe = o.getString("recipe"); title = o.getString("title"); if (o.has("frames")) frames = o.getLong("frames")
        tracks = o.getJSONArray("tracks").let { a -> List(a.length()) { i -> a.getJSONArray(i).let { Track(it.getString(0), it.getLong(1), it.optString(2)) } } }
    }

    fun paint(jpeg: ByteArray) { cover = jpeg; runCatching { picture.writeBytes(jpeg) } }

    /** Marks it as heard just now; the tapes that have not been heard for longest go first when room is needed. */
    fun touch() { used = System.currentTimeMillis() }

    /** Writes the notes. Only ever from the thread that writes the samples, too. */
    fun save() = runCatching {
        val o = JSONObject().put("recipe", recipe).put("title", title).put("frames", frames).put("used", used)
        o.put("tracks", JSONArray(tracks.map { JSONArray(listOf(it.title, it.from, it.style)) }))
        o.put("parts", lock.withLock { JSONArray(parts.flatMap { it.asList() }) })
        val out = about.startWrite(); try { out.write(o.toString().encodeToByteArray()); about.finishWrite(out) } catch (e: IOException) { about.failWrite(out) }
    }

    /** How many samples there are from here on without a gap. */
    fun ready(from: Long): Long = lock.withLock { parts.firstOrNull { it[0] <= from && from < it[1] }?.let { it[1] - from } ?: 0 }

    /** Where the next part that is already there begins, or else the end. */
    fun edge(from: Long): Long = lock.withLock { parts.firstOrNull { it[0] > from }?.get(0) ?: frames }

    fun trackAt(frame: Long): Int = tracks.indexOfLast { it.from <= frame }.coerceAtLeast(0)
    fun endOf(track: Int): Long = tracks.getOrNull(track + 1)?.from ?: frames

    fun write(from: Long, data: ByteArray, offset: Int) {
        val size = minOf((data.size - offset).toLong(), (frames - from) * FRAME).toInt(); var done = 0
        while (done < size) done += Os.pwrite(file.fd, data, offset + done, size - done, from * FRAME + done)
        lock.withLock {
            parts += longArrayOf(from, from + size / FRAME); parts.sortBy { it[0] }
            val merged = ArrayList<LongArray>()
            for (p in parts) { val l = merged.lastOrNull(); if (l != null && l[1] >= p[0]) l[1] = maxOf(l[1], p[1]) else merged += p }
            parts.clear(); parts += merged; more.signalAll()
        }
        save()
    }

    /** Reads samples from a place in bytes, and waits for them if they have not been rendered yet. */
    fun read(at: Long, into: ByteArray, offset: Int, length: Int): Int {
        val frame = at / FRAME
        val there = try {
            lock.withLock { while (ready(frame) == 0L) more.await(); ready(frame) }
        } catch (e: InterruptedException) { throw InterruptedIOException() }
        return Os.pread(file.fd, into, offset, minOf(length.toLong(), there * FRAME - at % FRAME).toInt(), at)
    }

    fun erase() { runCatching { file.close() }; dir.deleteRecursively() }

    /** One entry in the player's list for every track, all of them windows on the same file. */
    fun items(): List<MediaItem> = tracks.indices.map { item(it) }
    fun item(i: Int): MediaItem = MediaItem.Builder().setMediaId("$id/$i").setUri("tape://album/$id/$i").setMediaMetadata(
        MediaMetadata.Builder().setTitle(tracks[i].title).setArtist(tracks[i].style).setAlbumTitle(title).setTrackNumber(i + 1).setTotalTrackCount(tracks.size)
            .setIsPlayable(true).setIsBrowsable(false).apply { cover?.let { setArtworkData(it, MediaMetadata.PICTURE_TYPE_FRONT_COVER) } }.build()
    ).build()
}

/** All tapes on this phone. They are a cache: any of them can be rendered again, and the oldest make room for new ones. */
class Tapes(context: Context) {
    private val all = File(context.cacheDir, "tapes")
    private val root = File(all, context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime.toString(36))      // a new version of the app may play the same recipe differently
    private val open = HashMap<String, Tape>()

    init { all.listFiles()?.filter { it != root }?.forEach { it.deleteRecursively() }; root.mkdirs() }

    @Synchronized fun find(id: String): Tape? = open[id] ?: File(root, id).takeIf { it.isDirectory }?.let { Tape(it) }?.takeIf { it.known }?.also { open[id] = it }

    @Synchronized fun make(id: String): Tape = find(id) ?: Tape(File(root, id).apply { mkdirs() }).also { open[id] = it }

    /** Keeps the tapes within bounds: about six hours of music, and never the last of the phone's storage. */
    @Synchronized fun tidy(keep: Set<String>) {
        val tapes = root.listFiles()?.mapNotNull { d -> find(d.name) ?: d.deleteRecursively().let { null } }?.sortedBy { it.used } ?: return
        var sum = tapes.sumOf { it.bytes }
        for (t in tapes) { if (sum < ROOM && root.usableSpace > SPARE) return; if (t.id in keep) continue; sum -= t.bytes; open.remove(t.id); t.erase() }
    }

    private companion object { const val ROOM = 4_000_000_000L; const val SPARE = 1_500_000_000L }
}

/** How the player sees a track: as a WAV file of known length, whose samples may still be on their way. */
@OptIn(UnstableApi::class)
class TapeSource(private val tapes: Tapes) : BaseDataSource(false) {
    private var uri: Uri? = null
    private lateinit var tape: Tape
    private lateinit var head: ByteArray
    private var from = 0L; private var at = 0L; private var left = 0L; private var opened = false

    override fun open(spec: DataSpec): Long {
        transferInitializing(spec); uri = spec.uri
        val (id, n) = spec.uri.pathSegments; tape = tapes.find(id) ?: throw IOException("no tape $id")
        val track = n.toInt(); from = tape.tracks[track].from; val size = (tape.endOf(track) - from) * FRAME
        head = ByteBuffer.allocate(HEAD.toInt()).order(ByteOrder.LITTLE_ENDIAN).put("RIFF".encodeToByteArray()).putInt((36 + size).toInt()).put("WAVEfmt ".encodeToByteArray()).putInt(16).putShort(1).putShort(2)
            .putInt(RATE.toInt()).putInt((RATE * FRAME).toInt()).putShort(FRAME.toShort()).putShort(16).put("data".encodeToByteArray()).putInt(size.toInt()).array()
        at = spec.position; left = HEAD + size - at; if (spec.length != C.LENGTH_UNSET.toLong()) left = minOf(left, spec.length)
        opened = true; transferStarted(spec); return left
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0; if (left == 0L) return C.RESULT_END_OF_INPUT
        val want = minOf(length.toLong(), left).toInt()
        val n = if (at < HEAD) minOf(want, (HEAD - at).toInt()).also { System.arraycopy(head, at.toInt(), buffer, offset, it) } else tape.read(from * FRAME + at - HEAD, buffer, offset, want)
        at += n; left -= n; bytesTransferred(n); return n
    }

    override fun getUri(): Uri? = uri
    override fun close() { uri = null; if (opened) { opened = false; transferEnded() } }
}
