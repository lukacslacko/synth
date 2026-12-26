package com.lukacs.album

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.MutableContextWrapper
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat

/**
 * The page from album/, in one web view for the whole process. The screen borrows it while it is there; when it is not, the
 * page goes on rendering for the player. It is served from inside the app, and nothing it does reaches the network.
 */
@SuppressLint("SetJavaScriptEnabled", "RequiresFeature")       // every web view on Android 14 and later can do this
class Page(app: Context, recipe: String?, private val busy: () -> Boolean, heard: (String) -> Unit, parcel: (ByteArray) -> Unit, gone: () -> Unit) {
    private val around = MutableContextWrapper(app)         // menus open in a window of the activity, so the page has to know it while it is attached
    private val app = app
    private var line: JavaScriptReplyProxy? = null
    val web = WebView(around)
    private var lent = false                                // to a window that somebody may be looking at
    private val main = Handler(Looper.getMainLooper())
    private val nap = Runnable { if (!lent) { if (busy()) rest() else web.onPause() } }

    init {
        if (app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
        val files = WebViewAssetLoader.Builder().addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(app)).build()
        web.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false; allowFileAccess = false; allowContentAccess = false; setSupportZoom(false); textZoom = 100 }
        web.setBackgroundColor(FACE); web.isVerticalScrollBarEnabled = false; web.overScrollMode = WebView.OVER_SCROLL_NEVER
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)                    // it has work to do when nobody is looking, too
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = files.shouldInterceptRequest(request.url)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.host != HOST
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { end(); gone(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean { Log.i("AlbumPage", "${m.message()} (${m.sourceId().substringAfterLast('/')}:${m.lineNumber()})"); return true }
        }
        WebViewCompat.addWebMessageListener(web, "native", setOf("https://$HOST")) { _, message, _, _, reply ->
            line = reply; if (message.type == WebMessageCompat.TYPE_ARRAY_BUFFER) parcel(message.arrayBuffer) else message.data?.let(heard)
        }
        val m = app.resources.displayMetrics; web.measure(exactly(m.widthPixels), exactly(m.heightPixels)); web.layout(0, 0, m.widthPixels, m.heightPixels)      // it draws covers even if it never gets to a window
        load(recipe); rest()
    }
    private fun exactly(size: Int) = View.MeasureSpec.makeMeasureSpec(size, View.MeasureSpec.EXACTLY)

    fun load(recipe: String?) { web.loadUrl(Uri.parse("https://$HOST/album/index.html").buildUpon().encodedFragment(recipe).build().toString()) }
    fun tell(message: String) { if (!lent) { web.onResume(); rest() }; line?.postMessage(message) }

    /**
     * A page that has been out of sight for five minutes is frozen by the browser engine, no matter what it still has to do.
     * So when nobody looks, the page is taken off the window, where it counts as visible again, and it sleeps by our own
     * rules: whatever we tell it wakes it up, and a while after the work is done it is paused.
     */
    private fun rest() { main.removeCallbacks(nap); if (!lent) main.postDelayed(nap, 15_000) }

    /** Lets the page know whether anybody can see it. There is no point in moving pictures in the dark. */
    fun light() = tell("""{"is":"dark","on":${!lent}}""")

    /** Closes whatever is open on the page, or says that there was nothing to close. */
    fun close(nothing: () -> Unit) { web.evaluateJavascript("!!(window.album && window.album.close())") { if (it != "true") nothing() } }

    fun lend(to: Activity, frame: ViewGroup) { (web.parent as? ViewGroup)?.removeView(web); lent = true; main.removeCallbacks(nap); web.onResume(); around.baseContext = to; frame.addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)); light() }
    fun release() { (web.parent as? ViewGroup)?.removeView(web); around.baseContext = app; lent = false; light() }
    fun end() { (web.parent as? ViewGroup)?.removeView(web); main.removeCallbacks(nap); lent = true; line = null; web.destroy() }

    companion object { const val HOST = "appassets.androidplatform.net"; val FACE = Color.rgb(0xB7, 0xBB, 0xBB) }
}
