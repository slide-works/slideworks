package expo.modules.livespeech

import android.os.Bundle
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

// Holds the session ListenPlayback builds, for the service to publish.
object ListenSessionHolder {
  @Volatile var session: MediaSession? = null
}

// The foreground service (type mediaPlayback) behind Now Playing. ListenPlayback starts it from the foreground only.
class ListenService : MediaSessionService() {
  override fun onCreate() {
    super.onCreate()
    ListenSessionHolder.session?.let { addSession(it) }
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = ListenSessionHolder.session

  override fun onTaskRemoved(rootIntent: android.content.Intent?) {
    // The listener swiped the app away: stop with it.
    pauseAllPlayersAndStopSelf()
  }
}

// The lock-screen and notification "Jump to live" button (D39: a custom Media3 command).
object JumpToLiveButton {
  const val ACTION = "expo.modules.livespeech.JUMP_TO_LIVE"
  val command = SessionCommand(ACTION, Bundle.EMPTY)

  fun button(): CommandButton =
    CommandButton.Builder(CommandButton.ICON_NEXT).setDisplayName("Jump to live").setSessionCommand(command).build()

  fun callback(onJump: () -> Unit): MediaSession.Callback =
    object : MediaSession.Callback {
      override fun onConnect(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
      ): MediaSession.ConnectionResult =
        MediaSession.ConnectionResult.AcceptedResultBuilder(session)
          .setAvailableSessionCommands(
            MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(command).build()
          )
          .setCustomLayout(ImmutableList.of(button()))
          .build()

      override fun onCustomCommand(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
        customCommand: SessionCommand,
        args: Bundle,
      ): ListenableFuture<SessionResult> {
        if (customCommand.customAction == ACTION) onJump()
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
    }
}
