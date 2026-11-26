# GoogleService-Info.plist dosyasını Xcode projesine ekler (Firebase bildirimleri için). CI'da macOS'ta çalışır.
require 'xcodeproj'
proj_path = 'ios/App/App.xcodeproj'
project = Xcodeproj::Project.open(proj_path)
target = project.targets.find { |t| t.name == 'App' }
group = project.main_group.find_subpath('App', false)
unless group.files.any? { |f| f.path == 'GoogleService-Info.plist' }
  ref = group.new_reference('GoogleService-Info.plist')
  target.add_resources([ref])
  project.save
  puts 'GoogleService-Info.plist eklendi'
else
  puts 'GoogleService-Info.plist zaten ekli'
end
