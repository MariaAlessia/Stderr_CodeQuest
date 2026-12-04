import ExpoModulesCore

public class OpenmlsNativeModule: Module {
  private func consumeCString(_ ptr: UnsafeMutablePointer<CChar>?, fnName: String) -> String {
    guard let ptr = ptr else {
      return "{\"error\":\"null pointer from \(fnName)\"}"
    }
    defer { openmls_free_string(ptr) }
    return String(cString: ptr)
  }

  public func definition() -> ModuleDefinition {
    Name("OpenmlsNative")

    AsyncFunction("generateIdentity") { (identity: String) -> String in
      self.consumeCString(openmls_generate_identity(identity), fnName: "openmls_generate_identity")
    }

    AsyncFunction("createKeyPackage") { (stateJson: String, identity: String, signerJson: String) -> String in
      self.consumeCString(
        openmls_create_key_package(stateJson, identity, signerJson),
        fnName: "openmls_create_key_package"
      )
    }

    AsyncFunction("createGroup") { (stateJson: String, identity: String, signerJson: String) -> String in
      self.consumeCString(
        openmls_create_group(stateJson, identity, signerJson),
        fnName: "openmls_create_group"
      )
    }

    AsyncFunction("addMember") { (stateJson: String, groupIdB64: String, signerJson: String, keyPackageB64: String) -> String in
      self.consumeCString(
        openmls_add_member(stateJson, groupIdB64, signerJson, keyPackageB64),
        fnName: "openmls_add_member"
      )
    }

    AsyncFunction("processWelcome") { (stateJson: String, welcomeB64: String) -> String in
      self.consumeCString(
        openmls_process_welcome(stateJson, welcomeB64),
        fnName: "openmls_process_welcome"
      )
    }

    AsyncFunction("encryptMessage") { (stateJson: String, groupIdB64: String, signerJson: String, plaintextB64: String) -> String in
      self.consumeCString(
        openmls_encrypt_message(stateJson, groupIdB64, signerJson, plaintextB64),
        fnName: "openmls_encrypt_message"
      )
    }

    AsyncFunction("decryptMessage") { (stateJson: String, groupIdB64: String, messageB64: String) -> String in
      self.consumeCString(
        openmls_decrypt_message(stateJson, groupIdB64, messageB64),
        fnName: "openmls_decrypt_message"
      )
    }

    AsyncFunction("commitUpdate") { (stateJson: String, groupIdB64: String, signerJson: String) -> String in
      self.consumeCString(
        openmls_commit_update(stateJson, groupIdB64, signerJson),
        fnName: "openmls_commit_update"
      )
    }
  }
}
