package expo.modules.openmlsnative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OpenmlsNativeModule : Module() {
  companion object {
    init {
      System.loadLibrary("openmls_native")
    }

    @JvmStatic
    external fun nativeGenerateIdentity(identity: String): String

    @JvmStatic
    external fun nativeCreateKeyPackage(stateJson: String, identity: String, signerJson: String): String

    @JvmStatic
    external fun nativeCreateGroup(stateJson: String, identity: String, signerJson: String): String

    @JvmStatic
    external fun nativeAddMember(
      stateJson: String,
      groupIdB64: String,
      signerJson: String,
      keyPackageB64: String
    ): String

    @JvmStatic
    external fun nativeProcessWelcome(stateJson: String, welcomeB64: String): String

    @JvmStatic
    external fun nativeEncryptMessage(
      stateJson: String,
      groupIdB64: String,
      signerJson: String,
      plaintextB64: String
    ): String

    @JvmStatic
    external fun nativeDecryptMessage(stateJson: String, groupIdB64: String, messageB64: String): String

    @JvmStatic
    external fun nativeCommitUpdate(stateJson: String, groupIdB64: String, signerJson: String): String
  }

  override fun definition() = ModuleDefinition {
    Name("OpenmlsNative")

    AsyncFunction("generateIdentity") { identity: String ->
      nativeGenerateIdentity(identity)
    }

    AsyncFunction("createKeyPackage") { stateJson: String, identity: String, signerJson: String ->
      nativeCreateKeyPackage(stateJson, identity, signerJson)
    }

    AsyncFunction("createGroup") { stateJson: String, identity: String, signerJson: String ->
      nativeCreateGroup(stateJson, identity, signerJson)
    }

    AsyncFunction("addMember") { stateJson: String, groupIdB64: String, signerJson: String, keyPackageB64: String ->
      nativeAddMember(stateJson, groupIdB64, signerJson, keyPackageB64)
    }

    AsyncFunction("processWelcome") { stateJson: String, welcomeB64: String ->
      nativeProcessWelcome(stateJson, welcomeB64)
    }

    AsyncFunction("encryptMessage") { stateJson: String, groupIdB64: String, signerJson: String, plaintextB64: String ->
      nativeEncryptMessage(stateJson, groupIdB64, signerJson, plaintextB64)
    }

    AsyncFunction("decryptMessage") { stateJson: String, groupIdB64: String, messageB64: String ->
      nativeDecryptMessage(stateJson, groupIdB64, messageB64)
    }

    AsyncFunction("commitUpdate") { stateJson: String, groupIdB64: String, signerJson: String ->
      nativeCommitUpdate(stateJson, groupIdB64, signerJson)
    }
  }
}
