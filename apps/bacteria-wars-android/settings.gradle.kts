pluginManagement {
  repositories {
    google()
    mavenCentral()
  }
  // The versions live here rather than in a root build script, so the root
  // project applies no plugin and a wrapper run resolves none (see below).
  plugins {
    id("com.android.application") version "9.5.2"
    id("com.google.gms.google-services") version "4.6.0"
    id("com.google.firebase.crashlytics") version "3.0.8"
  }
}

dependencyResolutionManagement {
  repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
  repositories {
    google()
    mavenCentral()
  }
}

rootProject.name = "bacteria-wars-android"

// Renovate updates the wrapper with `./gradlew :wrapper …` where no Android
// SDK exists, and keeps the old checksum when that run fails (#3292). A
// wrapper run therefore leaves the app out: it needs only the JDK and the
// Gradle distribution. Gradle lists a task's options among the task names,
// so look for the task rather than compare the whole list. A wrapper run
// together with app tasks (`./gradlew wrapper assembleDebug`) is not supported.
val isWrapperRun = gradle.startParameter.taskNames.any { it.removePrefix(":") == "wrapper" }
if (!isWrapperRun) {
  include(":app")
}
