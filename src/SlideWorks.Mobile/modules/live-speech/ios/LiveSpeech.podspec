Pod::Spec.new do |s|
  s.name           = 'LiveSpeech'
  s.version        = '0.1.0'
  s.summary        = 'Text-to-speech that keeps playing with the screen locked'
  s.description    = 'The live-speech native module of the SlideWorks app'
  s.license        = 'MIT'
  s.author         = 'SlideWorks'
  s.homepage       = 'https://github.com/slide-works/slideworks'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/slide-works/slideworks.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
