Pod::Spec.new do |s|
  s.name           = 'OpenmlsNative'
  s.version        = '0.1.0'
  s.summary        = 'Native OpenMLS bindings for Expo'
  s.license        = 'MIT'
  s.author         = 'Stderr'
  s.homepage       = 'https://github.com/MariaAlessia/Stderr_CodeQuest'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.source_files = '*.{h,swift}'
  s.vendored_frameworks = 'OpenmlsNative.xcframework'
end
