import javax.inject.Inject

plugins {
    id("com.android.application")
}

/** The page is the app: album/ is copied into it as it is whenever the app is built, so there is only one version of the music. */
abstract class CopyPage : DefaultTask() {
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val from: DirectoryProperty
    @get:OutputDirectory abstract val into: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations

    @TaskAction fun copy() {
        files.sync {
            from(this@CopyPage.from) { into("album") }
            into(this@CopyPage.into)
        }
    }
}
val copyPage = tasks.register<CopyPage>("copyPage") { from.set(rootProject.layout.projectDirectory.dir("../album")) }
androidComponents { onVariants { it.sources.assets?.addGeneratedSourceDirectory(copyPage, CopyPage::into) } }

android {
    namespace = "com.lukacs.album"
    compileSdk { version = release(37) { minorApiLevel = 2 } }

    defaultConfig {
        applicationId = "com.lukacs.album"
        minSdk = 34
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug")          // for your own phone, over USB. A shop would want a key of its own
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    val media3 = "1.11.2"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-session:$media3")
    implementation("androidx.webkit:webkit:1.18.0")
}
