package com.raja.projectangel

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : TauriActivity() {
  private val micPermissionCode = 1001

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val needed = ArrayList<String>()
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.RECORD_AUDIO)
    }
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.CAMERA)
    }
    if (needed.isNotEmpty()) {
      ActivityCompat.requestPermissions(this, needed.toTypedArray(), micPermissionCode)
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    val baseClient = webView.webChromeClient
    webView.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(request: PermissionRequest) {
        runOnUiThread {
          val granted = ArrayList<String>()
          for (res in request.resources) {
            if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE || res == PermissionRequest.RESOURCE_VIDEO_CAPTURE) {
              granted.add(res)
            }
          }
          if (granted.isNotEmpty()) {
            request.grant(granted.toTypedArray())
          } else {
            baseClient?.onPermissionRequest(request) ?: request.deny()
          }
        }
      }

      override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<android.net.Uri>>?,
        fileChooserParams: FileChooserParams?
      ): Boolean {
        return baseClient?.onShowFileChooser(webView, filePathCallback, fileChooserParams)
          ?: super.onShowFileChooser(webView, filePathCallback, fileChooserParams)
      }

      override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
        return baseClient?.onJsAlert(view, url, message, result) ?: super.onJsAlert(view, url, message, result)
      }

      override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
        return baseClient?.onJsConfirm(view, url, message, result) ?: super.onJsConfirm(view, url, message, result)
      }

      override fun onJsPrompt(
        view: WebView?,
        url: String?,
        message: String?,
        defaultValue: String?,
        result: JsPromptResult?
      ): Boolean {
        return baseClient?.onJsPrompt(view, url, message, defaultValue, result)
          ?: super.onJsPrompt(view, url, message, defaultValue, result)
      }

      override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
        baseClient?.onGeolocationPermissionsShowPrompt(origin, callback)
          ?: super.onGeolocationPermissionsShowPrompt(origin, callback)
      }
    }
  }
}
