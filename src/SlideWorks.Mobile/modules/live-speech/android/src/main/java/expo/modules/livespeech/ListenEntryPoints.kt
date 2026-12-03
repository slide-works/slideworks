package expo.modules.livespeech

import java.util.concurrent.Executor

// Expo runs a module's functions on its own queue; Media3 and the sink's routing need the main looper. Every playback and
// session call goes through `main` (the main looper's executor in the app, a fake in tests), one task per call, so calls
// run on the main thread in the order they were made. `then` runs on the main thread after the call finished, so a
// promise resolves only once the work is done.
class ListenEntryPoints(private val controls: ListenControls, private val main: Executor) {
  fun <T> call(block: ListenControls.() -> T, then: (Result<T>) -> Unit) {
    main.execute { then(runCatching { controls.block() }) }
  }

  // For the synchronous JS functions, which return nothing: failures are dropped, as a bad call must not crash the app.
  fun fire(block: ListenControls.() -> Unit) = call(block) {}
}
