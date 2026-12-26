package com.lukacs.album

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors

/**
 * Stands between the page, which makes the music, and the player, which plays it.
 *
 * It keeps the tape ahead of the player, but in bursts: nothing is rendered until only a few minutes are left, then a good
 * quarter of an hour in one go, and then the page sleeps again. On the charger, where power costs nothing, it goes on to the
 * end of the album. Everything in here happens on the main thread, except for writing files.
 */
@OptIn(UnstableApi::class)
class Studio(private val app: Context) : Player.Listener {
    val tapes = Tapes(app)

    private class Want(val tape: Tape, val from: Long, val size: Long)
    private class Job(val number: Int, val tape: Tape, val from: Long, val since: Long = SystemClock.elapsedRealtime())

    private val main = Handler(Looper.getMainLooper())
    private val writer = Executors.newSingleThreadExecutor()
    private val memory = app.getSharedPreferences("album", Context.MODE_PRIVATE)
    private val awake = app.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "album:render").apply { setReferenceCounted(false) }

    private var tape: Tape? = memory.getString("tape", null)?.let { tapes.find(it) }       // what plays, or would if somebody pressed the button
    private var start = if (tape != null) memory.getLong("frame", 0) else 0                // and from where, as long as the player does not hold it
    private var player: Player? = null
    private var loaded: Tape? = null
    private var controller: ListenableFuture<MediaController>? = null
    private val whenThere = ArrayList<(Player) -> Unit>()
    private val resuming = ArrayList<SettableFuture<MediaSession.MediaItemsWithStartPosition>>()

    private var page: Page? = null
    private var greeted = false                 // has the page said hello since it was loaded?
    private var asked = 0                       // how often we have waited for that
    private var link: String? = null            // an album somebody has opened from outside
    private var order = 0                       // the number of the last order of the page that was carried out

    private var warm: Want? = null              // a moment that should be ready before anybody plays it
    private var job: Job? = null
    private var jobs = 0
    private var failures = 0
    private var burst = false
    private val again = Runnable { remember(); think() }
    private var swap: Runnable? = null          // one tape is fading out, and another is about to take over
    private val exports = HashMap<Int, Export>()     // only for the writer
    private var saving = 0

    // ---------- the page

    /** The page, for the screen or for work in the background. It lives as long as the process does. */
    fun page(): Page = page ?: Page(app, link ?: memory.getString("recipe", null), { job != null || saving > 0 || !greeted }, ::heard, ::parcel) { crashed() }.also { page = it; greeted = false; link = null }

    /** Its process has died, or was taken away to make room. What is on the tape plays on, and a new page takes over. */
    var onNewPage: (() -> Unit)? = null
    private fun crashed() { Log.w(TAG, "the page is gone, loading it again"); page = null; greeted = false; job = null; saving = 0; onNewPage?.invoke(); think() }

    /** A window could not be rendered, or not written. Try again, then with a fresh page, and then leave it. */
    private fun failed(why: String) { Log.w(TAG, "a window failed: $why"); job = null; if (++failures == 3) renew() else if (failures < 6) main.postDelayed(again, 500L * failures) }
    private fun renew() { page?.end(); crashed() }

    fun open(recipe: String) { if (greeted) tell("link") { put("recipe", recipe) } else { link = recipe; page?.load(recipe) } }

    private fun tell(what: String, more: JSONObject.() -> Unit = {}) { page?.tell(JSONObject().put("is", what).apply(more).toString()) }

    /** Tells the page what is really going on. It draws the picture and moves the playhead from this. */
    fun report() {
        if (!greeted) return; val t = tape; val p = player; val mine = p != null && t != null && loaded === t
        tell("state") {
            put("n", order); put("id", t?.id ?: ""); put("recipe", t?.recipe ?: ""); put("frame", frame())
            put("playing", mine && p!!.isPlaying); put("ended", mine && p!!.playbackState == Player.STATE_ENDED)
            put("waiting", mine && p!!.playWhenReady && !p.isPlaying && p.playbackState != Player.STATE_ENDED && p.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE)
        }
    }

    private fun heard(text: String) {
        val m = JSONObject(text); if (m.has("n")) order = m.getInt("n"); val named = if (m.has("id")) tapes.find(m.getString("id")) else null
        when (m.getString("do")) {
            "hello" -> { greeted = true; asked = 0; job = null; page?.light(); if (resuming.isNotEmpty()) tell("which"); report(); think() }
            "tape" -> { val t = tapes.make(m.getString("id")); t.describe(m); t.touch(); keep(t); val spare = setOfNotNull(t.id, tape?.id, loaded?.id, warm?.tape?.id, job?.tape?.id); writer.execute { tapes.tidy(spare) }; freshen(t) }
            "names" -> named?.let { it.describe(m); keep(it); freshen(it); if (it === tape) remember() }
            "cover" -> named?.let { it.paint(Base64.decode(m.getString("img"), Base64.DEFAULT)); freshen(it) }
            "load" -> named?.let { t ->                                                                  // the album on show. If something has played before, the button on the headphones should now start this one
                warm = Want(t, m.getLong("frame"), m.getLong("want")); if (!busy()) { val held = loaded; tape = t; start = if (resuming.isNotEmpty() && t.recipe == memory.getString("recipe", null)) memory.getLong("frame", 0).coerceIn(0, t.frames - RATE) else m.getLong("frame")
                    if (held != null) load(t, start); remember()
                    if (resuming.isNotEmpty()) { warm = null; resuming.forEach { it.set(from(t, true)) }; resuming.clear() } }; report(); think()
            }
            "warm" -> named?.let { warm = Want(it, m.getLong("frame"), m.getLong("want")); think() }
            "play" -> named?.let { play(it, m.getLong("frame")) }
            "pause" -> { still(); player?.pause(); report() }
            "resume" -> tape?.let { t -> if (player != null && loaded === t) { player!!.go(); report() } else play(t, start) }
            "failed" -> if (job?.number == m.optInt("job")) failed(m.optString("why"))
            "open" -> { saving++; export(m) { exports[it] = Export(app, m.getString("name"), m.getString("mime")) } }
            "close" -> { saving--; export(m) { exports.remove(it)?.close() } }
            "abort" -> { saving--; writer.execute { exports.remove(m.getInt("file"))?.abort() } }
            "share" -> app.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, m.getString("url")).putExtra(Intent.EXTRA_TITLE, m.getString("title")), null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            "copy" -> app.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, m.getString("text")))
        }
    }

    private fun export(m: JSONObject, step: (Int) -> Unit) = writer.execute { val file = m.getInt("file"); done(file, runCatching { step(file) }.exceptionOrNull()) }
    private fun done(file: Int, e: Throwable?) { main.post { tell("wrote") { put("file", file); if (e != null) put("why", e.message ?: e.toString()) } } }

    /** Bytes from the page: a window of the tape, or a piece of a file to save. */
    private fun parcel(data: ByteArray) {
        val head = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN); val kind = head.getInt(0); val number = head.getInt(4)
        if (kind == SAMPLES) {
            val j = job ?: return; if (j.number != number) return; val from = head.getDouble(8).toLong()
            writer.execute { val e = runCatching { j.tape.write(from, data, PARCEL) }.exceptionOrNull(); main.post { if (e != null) failed("the tape could not be written: $e") else { if (job === j) job = null; failures = 0; think() } } }
        } else if (kind == BYTES) writer.execute { done(number, runCatching { exports.getValue(number).write(data, PARCEL) }.exceptionOrNull()) }
    }

    // ---------- the player

    /** Where we are in the album, in samples. */
    private fun frame(): Long { val p = player; val t = tape ?: return 0; if (p == null || loaded !== t) return start; return (t.tracks[p.currentMediaItemIndex.coerceIn(t.tracks.indices)].from + p.currentPosition * RATE / 1000).coerceAtMost(t.frames) }

    private fun play(t: Tape, frame: Long) = withPlayer { p ->
        still(); failures = 0
        if (loaded != null && loaded !== t && p.isPlaying) { p.volume = 0f; swap = Runnable { still(); load(t, frame); p.go(); report(); think() }.also { main.postDelayed(it, 60) } } else { load(t, frame); p.go() }
        t.touch(); keep(t); report(); think()
    }
    private fun still() { swap?.let { main.removeCallbacks(it) }; swap = null; player?.volume = 1f }
    private fun Player.go() { failures = 0; if (playbackState == Player.STATE_IDLE) prepare(); if (playbackState == Player.STATE_ENDED) seekTo(0, 0); play() }

    /** Is it playing, or about to? A player that has come to the end still says that it wants to play. */
    private fun busy() = player?.let { it.playWhenReady && (it.playbackState == Player.STATE_READY || it.playbackState == Player.STATE_BUFFERING) } == true || swap != null

    private fun load(t: Tape, frame: Long) {
        val p = player ?: return; val i = t.trackAt(frame); val ms = (frame - t.tracks[i].from) * 1000 / RATE; tape = t; start = frame
        if (loaded === t) { p.seekTo(i, ms); if (p.playbackState == Player.STATE_IDLE) p.prepare() } else { loaded = t; p.setMediaItems(t.items(), i, ms); p.prepare() }
    }

    /** New names or a new picture, while the music goes on. */
    private fun freshen(t: Tape) { val p = player ?: return; if (loaded === t && p.mediaItemCount == t.tracks.size) p.replaceMediaItems(0, t.tracks.size, t.items()) }

    /** What to play when the button on the headphones is pressed and nothing is loaded, maybe days later. The phone may also just want to know what it would be. */
    fun resumption(really: Boolean): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
        tape?.let { return Futures.immediateFuture(from(it, really)) }
        if (!really) return Futures.immediateFailedFuture(IllegalStateException("nothing has been played yet"))
        return SettableFuture.create<MediaSession.MediaItemsWithStartPosition>().also { resuming += it; page(); if (greeted) tell("which") }      // no tape, as after an update of the app: the page makes the album again, and that starts it
    }
    private fun from(t: Tape, really: Boolean): MediaSession.MediaItemsWithStartPosition {
        val i = t.trackAt(start); if (really) { loaded = t; t.touch(); keep(t); main.post { think() } }
        return MediaSession.MediaItemsWithStartPosition(t.items(), i, (start - t.tracks[i].from) * 1000 / RATE)
    }

    private fun withPlayer(f: (Player) -> Unit) { val p = player; if (p != null) f(p) else { whenThere += f; connect() } }

    /** The player lives in the service. The two are held together while the app is on the screen, or wants to play; a service that plays looks after itself. */
    private fun connect() { if (controller == null) controller = MediaController.Builder(app, SessionToken(app, ComponentName(app, PlaybackService::class.java))).buildAsync() }
    private val part = Runnable { if (!shown && whenThere.isEmpty()) { controller?.let { MediaController.releaseFuture(it) }; controller = null } }
    private var shown = false
    fun show() { shown = true; main.removeCallbacks(part); connect(); report() }
    fun hide() { shown = false; if (whenThere.isEmpty()) part.run() }

    fun attach(p: Player) { player = p; p.addListener(this); main.post { val list = whenThere.toList(); whenThere.clear(); list.forEach { it(p) }; report(); if (!shown) main.postDelayed(part, 5000) } }
    fun detach() { start = frame(); remember(); player?.removeListener(this); player = null; loaded = null; report(); think() }

    override fun onEvents(p: Player, events: Player.Events) {
        if (events.containsAny(Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_POSITION_DISCONTINUITY)) {
            if (p.playbackState == Player.STATE_ENDED) { start = 0; if (p.playWhenReady) p.pause() }; remember(); report(); think()
        }
    }
    override fun onPlayerError(e: PlaybackException) { Log.w(TAG, "the player stopped", e); start = frame() }

    private fun keep(t: Tape) = writer.execute { t.save() }
    private fun remember() { val t = tape ?: return; memory.edit().putString("tape", t.id).putString("recipe", t.recipe).putLong("frame", if (player?.playbackState == Player.STATE_ENDED) 0 else frame()).apply() }

    // ---------- what to render next

    private fun think() {
        main.removeCallbacks(again); val p = player; val t = tape
        val playing = p != null && t != null && loaded === t && busy()
        warm?.let { w -> val r = w.tape.ready(w.from); if (r >= w.size || w.from + r >= w.tape.frames) { tell("warm") { put("id", w.tape.id) }; warm = null } }
        val at = frame(); val ahead = t?.ready(at) ?: 0; val behind = playing && at + ahead < t!!.frames
        val want = when {
            behind && ahead < 4 * RATE -> Want(t!!, at + ahead, 9 * RATE)                                 // somebody is listening, and is about to run dry
            warm != null -> warm!!.let { Want(it.tape, it.from + it.tape.ready(it.from), 14 * RATE) }
            behind && (ahead < LOW || burst && ahead < HIGH || charging()) -> { burst = true; Want(t!!, at + ahead, if (ahead < 40 * RATE) 25 * RATE else 75 * RATE) }
            else -> null
        }
        val j = job; if (j != null) {
            if (want != null && want.tape === j.tape && want.from == j.from) { if (SystemClock.elapsedRealtime() - j.since > 150_000) failed("no answer") else main.postDelayed(again, 30_000); return }      // it is being worked on
            tell("drop") { put("job", j.number) }; job = null                                               // not wanted any more
        }
        if (want == null) {
            burst = false; if (awake.isHeld) awake.release()
            if (playing) main.postDelayed(again, if (behind) ((ahead - LOW) * 1000 / RATE + 200).coerceIn(200, 60_000) else 60_000)      // asleep until the tape runs low
            return
        }
        awake.acquire(90_000); page(); if (!greeted) { if (++asked > 6) { asked = 0; renew() } else main.postDelayed(again, 5000); return }      // the page says hello when it is ready for work
        val next = Job(++jobs, want.tape, want.from); job = next
        tell("make") { put("job", next.number); put("id", next.tape.id); put("recipe", next.tape.recipe); put("from", next.from); put("to", next.tape.edge(next.from)); put("want", want.size) }
    }

    private fun charging() = app.getSystemService(BatteryManager::class.java).isCharging

    private companion object {
        const val TAG = "Album"
        const val LOW = 3 * 60 * RATE; const val HIGH = 15 * 60 * RATE
        const val SAMPLES = 0x45504154; const val BYTES = 0x45564153; const val PARCEL = 32
    }
}
