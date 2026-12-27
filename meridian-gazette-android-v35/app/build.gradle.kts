plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.meridian.gazette"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.meridian.gazette"
        minSdk = 26
        targetSdk = 34
        versionCode = 35
        versionName = "35.0"
    }

    val fixedKeystore = file("meridian-signing.jks")
    signingConfigs {
        if (fixedKeystore.exists()) {
            create("meridianFixed") {
                storeFile = fixedKeystore
                storePassword = System.getenv("MERIDIAN_KEYSTORE_PASS") ?: "meridian2026"
                keyAlias = System.getenv("MERIDIAN_KEY_ALIAS") ?: "meridian"
                keyPassword = System.getenv("MERIDIAN_KEY_PASS") ?: "meridian2026"
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (fixedKeystore.exists()) {
                signingConfig = signingConfigs.getByName("meridianFixed")
            }
        }
        release {
            isMinifyEnabled = false
            if (fixedKeystore.exists()) {
                signingConfig = signingConfigs.getByName("meridianFixed")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
