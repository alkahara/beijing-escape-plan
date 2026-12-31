plugins {
    id("com.chaquo.python")
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "cn.zhuyetrip.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "cn.zhuyetrip.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 20
        versionName = "0.7.13"
        ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true }
    testOptions.unitTests.isIncludeAndroidResources = true
    // The shared fixture goes into the APK. The API spec and notes stay in the repo.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/public-assets"))
    sourceSets["main"].assets.exclude("**/__pycache__/**", "**/*.pyc")
    sourceSets["main"].assets.exclude("**/.env*", "**/*.jks", "**/*.keystore", "**/local-review-key.txt")
}
chaquopy {
    defaultConfig {
        version = "3.11"
    }
}
kotlin { compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }

val copyRoute by tasks.registering(Sync::class) {
    from(rootProject.file("contracts/public-route.json"))
    into(layout.buildDirectory.dir("generated/public-assets"))
}
tasks.named("preBuild") { dependsOn(copyRoute) }

dependencies {
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.foundation:foundation:1.9.3")
    implementation("androidx.compose.material3:material3:1.3.2")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16")
    testImplementation("androidx.compose.ui:ui-test-junit4:1.9.3")
    debugImplementation("androidx.compose.ui:ui-test-manifest:1.9.3")
}
