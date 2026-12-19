import groovy.json.JsonSlurper

plugins {
  id("com.android.application")
  // Registers the app with the Firebase project of the game (app/google-services.json).
  id("com.google.gms.google-services")
  // Uploads the mapping and build ids Crashlytics needs to read a crash report.
  id("com.google.firebase.crashlytics")
}

// The app is a Trusted Web Activity: Chrome shows the game from this host
// (Firebase Hosting of apps/bacteria-game-remote, see ADR 0008) fullscreen,
// once the host's /.well-known/assetlinks.json names the app and the key it
// is signed with.
// The package name is read from that file, so the two cannot drift apart.
val host = "bacteria-wars.wolsok.de"
// The game tells the app from the browser by this source: the WebView
// fallback sends no referrer (isTwaSession in the game's support folder).
val launchUrl = "https://$host/?source=twa"
val assetLinks = rootDir.resolve("../bacteria-game-remote/src/.well-known/assetlinks.json")
val packageName = ((JsonSlurper().parse(assetLinks) as List<*>).single() as Map<*, *>)
  .let { it["target"] as Map<*, *> }["package_name"] as String

// The Play Games Services project is the game's Cloud project, the one of the
// Firebase app: its number is the game id the Play Games SDK asks for.
val googleServices = JsonSlurper().parse(projectDir.resolve("google-services.json")) as Map<*, *>
val gameServicesProjectId = (googleServices["project_info"] as Map<*, *>)["project_number"] as String

// The app follows the workspace release: 74.44.1 becomes version code
// 74044001, so every release counts up.
val release = (JsonSlurper().parse(rootDir.resolve("../../version.json")) as Map<*, *>)["version"] as String
val (major, minor, patch) = release.split(".").map(String::toInt)

// Release builds are signed only when a key is configured, see README.md.
val keystoreFile: String? = System.getenv("ANDROID_KEYSTORE_FILE")

android {
  namespace = packageName
  compileSdk = 37

  defaultConfig {
    minSdk = 24
    targetSdk = 37
    versionCode = major * 1_000_000 + minor * 1_000 + patch
    versionName = release

    manifestPlaceholders["hostName"] = host
    manifestPlaceholders["launchUrl"] = launchUrl
    resValue("color", "background", "#060e19")
    resValue("string", "game_services_project_id", gameServicesProjectId)
    // Android string resources drop bare double quotes, hence the backslashes.
    resValue(
      "string",
      "asset_statements",
      """[{\"relation\": [\"delegate_permission/common.handle_all_urls\"], \"target\": {\"namespace\": \"web\", \"site\": \"https://$host\"}}]""",
    )
  }

  buildFeatures {
    resValues = true
  }

  signingConfigs {
    if (keystoreFile != null) {
      create("release") {
        storeFile = file(keystoreFile)
        storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        keyAlias = System.getenv("ANDROID_KEY_ALIAS")
        keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
      }
    }
  }

  buildTypes {
    release {
      signingConfig = signingConfigs.findByName("release")
    }
  }
}

dependencies {
  implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
  // The Firebase app `de.wolsok.bacteriawars` of the project `bacteria-wars`: the
  // Android OAuth client Play Games Services asks for lives there (see README.md),
  // and Analytics counts the app's installs and opens beside the web game's.
  implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
  implementation("com.google.firebase:firebase-analytics")
  // Reports crashes of the app's own code (Play Games, Play Billing, the launcher) to
  // Crashlytics; the game inside Chrome reports to Sentry (#3382). It starts itself.
  implementation("com.google.firebase:firebase-crashlytics")
  // Play Games Services: signs the player in to Play Games on launch (BacteriaWarsApplication).
  implementation("com.google.android.gms:play-services-games-v2:22.1.0")
  // Tips through Play Billing, offered to the game by the Digital Goods API.
  implementation("com.google.androidbrowserhelper:billing:1.2.0")

  // JVM tests of the launcher's plain Java logic (LaunchWatchdog), no device needed.
  testImplementation("junit:junit:4.13.2")
}
