package expo.modules.livespeech

import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

// The media session's view of playback: one live item, Play/Pause only. The lock screen and notification drive it;
// onPlayWhenReady reports their taps. All calls are on the main thread.
class ListenPlayer(looper: Looper, private val onPlayWhenReady: (Boolean) -> Unit) : SimpleBasePlayer(looper) {
  private var playWhenReady = true
  private var title = ""
  private var artist = ""
  private var artwork: ByteArray? = null

  fun setNowPlaying(title: String, artist: String, artwork: ByteArray?) {
    this.title = title
    this.artist = artist
    if (artwork != null) this.artwork = artwork
    invalidateState()
  }

  // JS or the pause timer paused or resumed: reflect it without reporting a tap.
  fun setPlaying(playing: Boolean) {
    playWhenReady = playing
    invalidateState()
  }

  override fun getState(): State {
    val metadata =
      MediaMetadata.Builder()
        .setTitle(title)
        .setArtist(artist)
        .apply { artwork?.let { setArtworkData(it, MediaMetadata.PICTURE_TYPE_FRONT_COVER) } }
        .build()
    val item = MediaItem.Builder().setMediaId("live").setMediaMetadata(metadata).build()
    val commands =
      Player.Commands.Builder()
        .addAll(
          Player.COMMAND_PLAY_PAUSE,
          Player.COMMAND_GET_CURRENT_MEDIA_ITEM,
          Player.COMMAND_GET_METADATA,
          Player.COMMAND_GET_TIMELINE,
        )
        .build()
    return State.Builder()
      .setAvailableCommands(commands)
      .setPlayWhenReady(playWhenReady, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
      .setPlaybackState(Player.STATE_READY)
      .setPlaylist(
        listOf(MediaItemData.Builder("live").setMediaItem(item).setIsDynamic(true).setDurationUs(C.TIME_UNSET).build())
      )
      .setCurrentMediaItemIndex(0)
      .build()
  }

  override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
    this.playWhenReady = playWhenReady
    onPlayWhenReady(playWhenReady)
    return Futures.immediateVoidFuture()
  }
}
