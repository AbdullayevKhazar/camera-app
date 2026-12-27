Pod::Spec.new do |s|
  internal = ENV['EAS_BUILD_PROFILE'] == 'testflight-internal'
  if internal
    raise 'Invalid internal build environment' unless ENV['EAS_BUILD_PLATFORM'] == 'ios' && ENV['FRAME_INTERNAL_PRO'] == '1'
    s.pod_target_xcconfig = { 'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) FRAME_INTERNAL_PRO' }
  elsif ENV.key?('FRAME_INTERNAL_PRO')
    raise 'Internal Pro is forbidden in this build'
  end
  s.name = 'FrameEngineKit'
  s.version = '1.0.0'
  s.summary = 'Local camera and color pipeline'
  s.author = 'Frame'
  s.homepage = 'https://expo.dev'
  s.license = 'Proprietary'
  s.platform = :ios, '16.4'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.resources = 'LUTs/*.lut33'
  s.swift_version = '5.9'
end
