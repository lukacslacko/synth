package com.lukacs.album

import android.app.PendingIntent
import android.content.Intent
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.util.ExperimentalApi
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.RenderersFactory
import androidx.media3.exoplayer.audio.AudioTrackAudioOutputProvider
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.DefaultAudioTrackBufferSizeProvider
import androidx.media3.exoplayer.audio.MediaCodecAudioRenderer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.wav.WavExtractor
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Plays the tape with the screen off, under the usual controls: the notification, the lock screen, the button on the
 * headphones, a car. The player is given large buffers, so that it wakes the processor every few seconds and not all the time.
 */
@OptIn(UnstableApi::class, ExperimentalApi::class)
class PlaybackService : MediaSessionService() {
    private lateinit var session: MediaSession
    private val studio get() = (application as AlbumApp).studio

    override fun onCreate() {
        super.onCreate()
        val buffers = DefaultAudioTrackBufferSizeProvider.Builder().setTargetPcmBufferDurationUs(3_000_000).build()
        val sink = DefaultAudioSink.Builder(this).setAudioOutputProvider(AudioTrackAudioOutputProvider.Builder(this).setAudioTrackBufferSizeProvider(buffers).build()).build()
        val sound = RenderersFactory { handler, _, audio, _, _ -> arrayOf(MediaCodecAudioRenderer(this, MediaCodecSelector.DEFAULT, handler, audio, sink)) }
        val tapes = ProgressiveMediaSource.Factory({ TapeSource(studio.tapes) }, ExtractorsFactory { arrayOf(WavExtractor()) })
        val player = ExoPlayer.Builder(this, sound, tapes)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)      // steps back for calls and for other players
            .setHandleAudioBecomingNoisy(true)                                                                                                  // unplugged headphones mean pause, not loudspeaker
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .setLoadControl(DefaultLoadControl.Builder().setBufferDurationsMs(20_000, 40_000, 400, 1_000).build())
            .experimentalSetDynamicSchedulingEnabled(true)
            .build()
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, player).setSessionActivity(open).setCallback(object : MediaSession.Callback {
            override fun onPlaybackResumption(mediaSession: MediaSession, controller: MediaSession.ControllerInfo, isForPlayback: Boolean) = studio.resumption(isForPlayback)
        }).build()
        studio.attach(player)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onDestroy() { studio.detach(); session.player.release(); session.release(); super.onDestroy() }
}
