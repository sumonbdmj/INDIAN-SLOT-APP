package com.infinityslot.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.webkit.*
import android.widget.*
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Infinity Slot for Android: the website runs in one web view; the extension's own files run unchanged inside it,
 * and a second, hidden web view plays the extension's "background" role. assets/shim.js gives both the small part of the
 * Chrome extension API that the extension uses; this class is the other end of that bridge (storage, messages, speech, notifications, network).
 */
class MainActivity : Activity() {
    private lateinit var site: WebView
    private lateinit var bg: WebView
    private lateinit var urlBox: EditText
    private val ui = Handler(Looper.getMainLooper())
    private val io = Executors.newCachedThreadPool()
    private val token = UUID.randomUUID().toString()
    private val ridGen = AtomicInteger(1000)
    private val pendingMsg = ConcurrentHashMap<Int, Pair<String, Int>>()   // message id -> (asking side, call id)
    private val pendingExec = ConcurrentHashMap<Int, Pair<String, Int>>()
    private val local = ConcurrentHashMap<String, String>()                 // key -> JSON text (kept on disk)
    private val session = ConcurrentHashMap<String, String>()               // key -> JSON text (memory only)
    private lateinit var storeDir: File
    private var siteReady = false
    private var bgReady = false
    private var siteUrl = ""
    private var panelShown = true
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var chooserCb: ValueCallback<Array<Uri>>? = null
    private val hosts = Regex("^(([a-z0-9-]+\\.)*ivacbd\\.com|checkout\\.dgepay\\.net)$", RegexOption.IGNORE_CASE)
    private val manifestText: String by lazy { asset("manifest.json")?.toString(Charsets.UTF_8) ?: "{\"version\":\"0\"}" }
    private val shimText: String by lazy { (assets.open("shim.js").readBytes().toString(Charsets.UTF_8)).replace("__ASP_TOKEN__", token) }

    private val contentFiles = listOf("config.js", "storage.js", "voice.js", "device.js", "license.js", "pdftools.js", "profiles.js", "dom.js", "otp.js", "login.js", "upload.js", "booking.js", "panel.js", "content.js")
    private val dgeFiles = listOf("config.js", "storage.js", "dgepay.js")
    private val bgFiles = listOf("config.js", "storage.js", "license.js", "voice.js", "background.js")

    // ---------- helpers ----------
    private fun asset(path: String): ByteArray? {
        if (path.contains("..")) return null
        return try { assets.open("ext/$path").use { it.readBytes() } } catch (e: Exception) { null }
    }
    private fun js(w: WebView?, code: String) { ui.post { try { w?.evaluateJavascript(code, null) } catch (e: Exception) { } } }
    private fun sideView(side: String): WebView? = if (side == "bg") bg else site
    private fun other(side: String) = if (side == "bg") "site" else "bg"
    private fun ready(side: String) = if (side == "bg") bgReady else siteReady
    private fun jsonText(v: Any?): String = when (v) {
        null, JSONObject.NULL -> "null"
        is String -> JSONObject.quote(v)
        else -> v.toString()
    }
    private fun parse(text: String?): Any? = if (text == null) null else try { JSONTokener(text).nextValue() } catch (e: Exception) { null }
    private fun res(side: String, id: Int, ok: Boolean, json: String?) {
        js(sideView(side), "window.__aspRes&&__aspRes($id,$ok," + (if (json == null) "null" else JSONObject.quote(json)) + ")")
    }
    private fun push(side: String, kind: String, json: String) {
        js(sideView(side), "window.__aspPush&&__aspPush('$kind'," + JSONObject.quote(json) + ")")
    }
    private fun fileFor(key: String) = File(storeDir, URLEncoder.encode(key, "UTF-8"))

    private fun startJs(side: String): String =
        "if(window.top===window){window.__ASP_SIDE='$side';window.__ASP_MANIFEST=" + manifestText + ";\n" + shimText + "\n}"

    private fun docStartScript(): String {
        val nw = asset("netwatch.js")?.toString(Charsets.UTF_8) ?: ""
        val ea = asset("early.js")?.toString(Charsets.UTF_8) ?: ""
        return startJs("site") + "\nif(window.top===window&&/ivacbd\\.com$/.test(location.hostname)){\n" + nw + "\n" + ea + "\n}"
    }

    // ---------- the bridge ----------
    inner class Bridge(private val side: String) {
        @JavascriptInterface fun assetB64(t: String, path: String): String {
            if (t != token) return ""
            val b = asset(path) ?: return ""
            return Base64.encodeToString(b, Base64.NO_WRAP)
        }
        @JavascriptInterface fun assetText(t: String, path: String): String {
            if (t != token) return ""
            return asset(path)?.toString(Charsets.UTF_8) ?: ""
        }
        @JavascriptInterface fun call(t: String, id: Int, op: String, argsJson: String) {
            if (t != token) return
            io.execute {
                try { handle(side, id, op, JSONObject(argsJson)) } catch (e: Exception) { res(side, id, false, JSONObject().put("error", e.toString()).toString()) }
            }
        }
    }

    private fun area(name: String) = if (name == "session") session else local

    private fun pick(map: ConcurrentHashMap<String, String>, keys: Any?): JSONObject {
        val out = JSONObject()
        when (keys) {
            null, JSONObject.NULL -> { for ((k, v) in map) out.put(k, parse(v)) }
            is String -> map[keys]?.let { out.put(keys, parse(it)) }
            is JSONArray -> for (i in 0 until keys.length()) { val k = keys.getString(i); map[k]?.let { out.put(k, parse(it)) } }
            is JSONObject -> { val ki = keys.keys(); while (ki.hasNext()) { val k = ki.next(); out.put(k, if (map.containsKey(k)) parse(map[k]) else keys.get(k)) } }
        }
        return out
    }

    private fun announce(areaName: String, changes: JSONObject) {
        if (changes.length() == 0) return
        val p = JSONObject().put("area", areaName).put("changes", changes).toString()
        push("site", "changed", p); push("bg", "changed", p)
    }

    private fun handle(side: String, id: Int, op: String, a: JSONObject) {
        when (op) {
            "storage.get" -> res(side, id, true, pick(area(a.optString("area")), if (a.isNull("keys")) null else a.get("keys")).toString())
            "storage.set" -> {
                val name = a.optString("area"); val map = area(name); val items = a.getJSONObject("items"); val ch = JSONObject()
                val ki = items.keys()
                while (ki.hasNext()) {
                    val k = ki.next(); val nv = jsonText(items.get(k)); val old = map.put(k, nv)
                    ch.put(k, JSONObject().put("newValue", parse(nv)).also { o -> if (old != null) o.put("oldValue", parse(old)) })
                    if (name != "session") { try { fileFor(k).writeText(nv) } catch (e: Exception) { } }
                }
                res(side, id, true, "{}"); announce(name, ch)
            }
            "storage.remove" -> {
                val name = a.optString("area"); val map = area(name); val ch = JSONObject()
                val ks = a.get("keys"); val list = ArrayList<String>()
                if (ks is JSONArray) { for (i in 0 until ks.length()) list.add(ks.getString(i)) } else { list.add(ks.toString()) }
                for (k in list) { val old = map.remove(k); if (old != null) { ch.put(k, JSONObject().put("oldValue", parse(old))); if (name != "session") fileFor(k).delete() } }
                res(side, id, true, "{}"); announce(name, ch)
            }
            "storage.clear" -> {
                val name = a.optString("area"); val map = area(name); val ch = JSONObject()
                for ((k, v) in map) { ch.put(k, JSONObject().put("oldValue", parse(v))); if (name != "session") fileFor(k).delete() }
                map.clear(); res(side, id, true, "{}"); announce(name, ch)
            }
            "msg.send" -> {
                val to = other(side)
                if (!ready(to)) { res(side, id, true, "{\"__none\":true}"); return }
                val r = ridGen.incrementAndGet(); pendingMsg[r] = Pair(side, id)
                val sender = if (side == "bg") JSONObject().put("id", "asp") else JSONObject().put("tab", JSONObject().put("id", 1).put("url", siteUrl))
                push(to, "msg", JSONObject().put("rid", r).put("msg", a.get("msg")).put("sender", sender).toString())
            }
            "msg.reply" -> {
                val p = pendingMsg.remove(a.getInt("rid")) ?: return
                res(p.first, p.second, true, a.get("res").toString())
            }
            "scripting.exec" -> {
                if (!siteReady) { res(side, id, true, "null"); return }
                val r = ridGen.incrementAndGet(); pendingExec[r] = Pair(side, id)
                push("site", "exec", JSONObject().put("rid", r).put("src", a.getString("src")).toString())
            }
            "exec.reply" -> {
                val p = pendingExec.remove(a.getInt("rid")) ?: return
                if (a.optBoolean("ok")) res(p.first, p.second, true, jsonText(if (a.isNull("result")) null else a.get("result")))
                else res(p.first, p.second, false, JSONObject().put("error", a.optString("error")).toString())
            }
            "site.url" -> res(side, id, true, JSONObject.quote(siteUrl))
            "site.load" -> { val u = a.optString("url"); if (u.startsWith("https://") || u.startsWith("http://")) ui.post { site.loadUrl(u) }; res(side, id, true, "{}") }
            "notify" -> { notify(a.optString("title", "Infinity Slot"), a.optString("message")); res(side, id, true, "{\"ok\":true}") }
            "tts.speak" -> { speak(a); res(side, id, true, "{\"ok\":true}") }
            "tts.stop" -> { ui.post { tts?.stop() }; res(side, id, true, "{}") }
            "http" -> res(side, id, true, httpCall(a))
            else -> res(side, id, false, "{\"error\":\"unknown op\"}")
        }
    }

    private fun httpCall(a: JSONObject): String {
        return try {
            val u = URL(a.getString("url"))
            if (u.protocol != "https" && u.protocol != "http") return "{\"error\":\"bad url\"}"
            val c = u.openConnection() as HttpURLConnection
            c.requestMethod = a.optString("method", "GET"); c.connectTimeout = a.optInt("timeout", 15000); c.readTimeout = a.optInt("timeout", 15000)
            val h = a.optJSONObject("headers")
            if (h != null) { val hi = h.keys(); while (hi.hasNext()) { val k = hi.next(); c.setRequestProperty(k, h.getString(k)) } }
            val body = if (a.isNull("body")) null else a.optString("body")
            if (body != null && c.requestMethod != "GET") { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) } }
            val code = c.responseCode
            val stream = if (code >= 400) c.errorStream else c.inputStream
            val txt = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            JSONObject().put("status", code).put("body", txt).put("headers", JSONObject().put("Content-Type", c.contentType ?: "application/json")).toString()
        } catch (e: Exception) { JSONObject().put("error", e.toString()).toString() }
    }

    private fun notify(title: String, message: String) {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel("asp", "Infinity Slot", NotificationManager.IMPORTANCE_HIGH))
            val b = if (Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(this, "asp") else android.app.Notification.Builder(this)
            b.setContentTitle(title).setContentText(message).setSmallIcon(android.R.drawable.ic_dialog_info).setAutoCancel(true)
            nm.notify((System.currentTimeMillis() % 100000).toInt(), b.build())
        } catch (e: Exception) { }
    }

    private fun speak(a: JSONObject) {
        ui.post {
            val t = tts ?: return@post
            if (!ttsReady) return@post
            val times = a.optInt("times", 1).coerceIn(1, 5)
            val bnOk = t.isLanguageAvailable(Locale("bn", "BD")) >= TextToSpeech.LANG_AVAILABLE
            val text: String
            if (bnOk) { t.language = Locale("bn", "BD"); text = a.optString("text") }
            else { t.language = Locale.US; text = if (a.has("textEn")) a.optString("textEn") else a.optString("text") }
            t.stop()
            for (i in 0 until times) t.speak(text, if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "asp$i")
        }
    }

    // ---------- UI ----------
    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        storeDir = File(filesDir, "store"); storeDir.mkdirs()
        storeDir.listFiles()?.forEach { f -> try { local[URLDecoder.decode(f.name, "UTF-8")] = f.readText() } catch (e: Exception) { } }
        tts = TextToSpeech(this) { st -> ttsReady = (st == TextToSpeech.SUCCESS) }
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setBackgroundColor(Color.parseColor("#0e1a14")); setPadding(4, 4, 4, 4) }
        fun btn(t: String, f: () -> Unit) = Button(this).apply { text = t; textSize = 14f; isAllCaps = false; minWidth = 0; minimumWidth = 0; setPadding(18, 0, 18, 0); setOnClickListener { f() } }
        urlBox = EditText(this).apply {
            setText("https://appointment.ivacbd.com/"); setSingleLine(); textSize = 12f; setTextColor(Color.WHITE)
            imeOptions = EditorInfo.IME_ACTION_GO
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        bar.addView(btn("◀") { if (site.canGoBack()) site.goBack() })
        bar.addView(btn("⟳") { site.reload() })
        bar.addView(urlBox)
        bar.addView(btn("Go") { site.loadUrl(fixUrl(urlBox.text.toString())) })
        bar.addView(btn("∞") { panelShown = !panelShown; push("site", "msg", JSONObject().put("rid", ridGen.incrementAndGet()).put("msg", JSONObject().put("type", "ASP_TOGGLE")).put("sender", JSONObject()).toString()) })
        urlBox.setOnEditorActionListener { _, _, _ -> site.loadUrl(fixUrl(urlBox.text.toString())); true }

        val frame = FrameLayout(this).apply { layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f) }
        site = WebView(this); bg = WebView(this)
        frame.addView(site, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        frame.addView(bg, FrameLayout.LayoutParams(1, 1)); bg.alpha = 0.01f
        root.addView(bar); root.addView(frame)
        setContentView(root)
        WebView.setWebContentsDebuggingEnabled(true)
        setupSite(); setupBg()
        site.loadUrl(fixUrl(urlBox.text.toString()))
    }

    private fun fixUrl(s: String): String { val t = s.trim(); return if (t.startsWith("http://") || t.startsWith("https://")) t else "https://$t" }

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun setupSite() {
        site.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; databaseEnabled = true
            javaScriptCanOpenWindowsAutomatically = true; setSupportMultipleWindows(false)
            loadWithOverviewMode = true; useWideViewPort = true; builtInZoomControls = true; displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            val d = WebSettings.getDefaultUserAgent(this@MainActivity)
            userAgentString = d.replace("; wv", "").replace(Regex("Version/\\d+\\.\\d+ "), "")
        }
        CookieManager.getInstance().apply { setAcceptCookie(true); setAcceptThirdPartyCookies(site, true) }
        site.addJavascriptInterface(Bridge("site"), "AspNative")
        var docStart = false
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            try {
                val script = docStartScript()
                WebViewCompat.addDocumentStartJavaScript(site, script, setOf("https://*.ivacbd.com", "https://ivacbd.com", "https://checkout.dgepay.net"))
                docStart = true
            } catch (e: Exception) { docStart = false }
        }
        val early = docStart
        site.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean = false
            override fun onPageStarted(v: WebView, url: String, f: android.graphics.Bitmap?) {
                siteReady = false; siteUrl = url; urlBox.setText(url)
                if (!early && hostOk(url)) js(site, docStartScript())
            }
            override fun onPageFinished(v: WebView, url: String) {
                siteUrl = url; urlBox.setText(url)
                if (!hostOk(url)) return
                val files = if (Regex("^https://checkout\\.dgepay\\.net", RegexOption.IGNORE_CASE).containsMatchIn(url)) dgeFiles else contentFiles
                // load the extension's content scripts once per page (a flag in the page stops a second load)
                v.evaluateJavascript("(window.__aspLoaded?1:0)") { r ->
                    if (r == "1") { siteReady = true; return@evaluateJavascript }
                    js(site, "window.__aspLoaded=1;")
                    js(site, startJs("site"))
                    for (f in files) { val t = asset(f)?.toString(Charsets.UTF_8); if (t != null) js(site, t) }
                    ui.postDelayed({
                        siteReady = true
                        if (panelShown) push("site", "msg", JSONObject().put("rid", ridGen.incrementAndGet()).put("msg", JSONObject().put("type", "ASP_SHOW")).put("sender", JSONObject()).toString())
                    }, 1200)
                }
            }
        }
        site.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(w: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                chooserCb?.onReceiveValue(null); chooserCb = cb
                return try {
                    val i = Intent(Intent.ACTION_GET_CONTENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"; putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.mode == FileChooserParams.MODE_OPEN_MULTIPLE) }
                    startActivityForResult(Intent.createChooser(i, "Choose file"), 77); true
                } catch (e: Exception) { chooserCb = null; false }
            }
        }
    }

    private fun hostOk(url: String): Boolean = try { hosts.matches(Uri.parse(url).host ?: "") } catch (e: Exception) { false }

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun setupBg() {
        bg.settings.javaScriptEnabled = true
        bg.settings.domStorageEnabled = true
        bg.addJavascriptInterface(Bridge("bg"), "AspNative")
        bg.webViewClient = object : WebViewClient() {
            override fun onPageFinished(v: WebView, url: String) {
                if (bgReady) return
                js(bg, startJs("bg"))
                for (f in bgFiles) { val t = asset(f)?.toString(Charsets.UTF_8); if (t != null) js(bg, t) }
                ui.postDelayed({ bgReady = true }, 800)
            }
        }
        bg.loadDataWithBaseURL("https://asp-ext.invalid/", "<html><body></body></html>", "text/html", "utf-8", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(req: Int, code: Int, data: Intent?) {
        if (req == 77) {
            val cb = chooserCb; chooserCb = null
            val out: Array<Uri>? = if (code == RESULT_OK && data != null) {
                val clip = data.clipData
                if (clip != null) Array(clip.itemCount) { i -> clip.getItemAt(i).uri } else data.data?.let { arrayOf(it) }
            } else null
            cb?.onReceiveValue(out)
        } else super.onActivityResult(req, code, data)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (site.canGoBack()) site.goBack() else super.onBackPressed() }
    override fun onPause() { super.onPause(); CookieManager.getInstance().flush() }
    override fun onDestroy() { tts?.shutdown(); super.onDestroy() }
}
