package com.lukacs.album

import android.app.Application

class AlbumApp : Application() {
    val studio by lazy { Studio(this) }
}
