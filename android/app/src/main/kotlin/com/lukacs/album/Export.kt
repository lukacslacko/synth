package com.lukacs.album

import android.content.ContentValues
import android.content.Context
import android.os.Environment
import android.provider.MediaStore
import java.io.IOException

/** A file on its way into the phone's Music or Pictures folder. Others see it only when it is complete. */
class Export(context: Context, name: String, mime: String) {
    private val store = context.contentResolver
    private val picture = mime.startsWith("image/")
    private val uri = store.insert(if (picture) MediaStore.Images.Media.EXTERNAL_CONTENT_URI else MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name); put(MediaStore.MediaColumns.MIME_TYPE, mime); put(MediaStore.MediaColumns.IS_PENDING, 1)
        put(MediaStore.MediaColumns.RELATIVE_PATH, (if (picture) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_MUSIC) + "/Album")
    }) ?: throw IOException("the phone did not make the file")
    private val out = store.openOutputStream(uri) ?: throw IOException("the file could not be opened")

    fun write(data: ByteArray, from: Int) = out.write(data, from, data.size - from)
    fun close() { out.close(); store.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null) }
    fun abort() { runCatching { out.close() }; store.delete(uri, null, null) }
}
