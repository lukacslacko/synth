package com.lukacs.album

import android.app.Activity
import android.content.Intent
import android.media.AudioManager
import android.os.Bundle
import android.view.WindowInsets
import android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
import android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher

/** A window for the page. The music does not depend on it. */
class MainActivity : Activity() {
    private val studio get() = (application as AlbumApp).studio
    private lateinit var frame: FrameLayout

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        frame = FrameLayout(this).apply { setBackgroundColor(Page.FACE) }; setContentView(frame)
        window.insetsController?.setSystemBarsAppearance(LIGHT, LIGHT)
        frame.setOnApplyWindowInsetsListener { v, insets ->
            val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); WindowInsets.CONSUMED
        }
        if (state == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) follow(intent)
        show(); volumeControlStream = AudioManager.STREAM_MUSIC
        onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { studio.page().close { moveTaskToBack(true) } }      // back closes what is open, and then leaves, but it never undoes anything
    }

    private fun show() = studio.page().lend(this, frame)
    private val again = { show() }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); follow(intent) }

    /** A link to an album, opened or shared: everything after the # is its recipe. */
    private fun follow(intent: Intent) {
        val text = when (intent.action) { Intent.ACTION_VIEW -> intent.dataString; Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT); else -> null } ?: return
        Regex("#(\\S+)").find(text)?.let { studio.open(it.groupValues[1]) }
    }

    override fun onStart() { super.onStart(); if (frame.childCount == 0) show(); studio.onNewPage = again; studio.show() }
    override fun onStop() { super.onStop(); if (studio.onNewPage === again) { studio.onNewPage = null; if (frame.childCount > 0) studio.page().release(); studio.hide() } }
    override fun onDestroy() { if (frame.childCount > 0) studio.page().release(); super.onDestroy() }

    private companion object { const val LIGHT = APPEARANCE_LIGHT_STATUS_BARS or APPEARANCE_LIGHT_NAVIGATION_BARS }
}
