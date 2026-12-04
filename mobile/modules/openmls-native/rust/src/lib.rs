use std::ffi::{CStr, CString};
use std::os::raw::c_char;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use openmls::prelude::{
    tls_codec::{Deserialize as TlsDeserialize, Serialize as TlsSerialize},
    BasicCredential, Ciphersuite, CredentialWithKey, GroupId, KeyPackage, KeyPackageIn,
    LeafNodeParameters, MlsGroup, MlsGroupCreateConfig, MlsGroupJoinConfig, MlsMessageBodyIn,
    MlsMessageIn, OpenMlsProvider, ProcessedMessageContent, ProtocolVersion, StagedWelcome,
};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use serde::Serialize;

const CIPHERSUITE: Ciphersuite =
    Ciphersuite::MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519;

#[derive(Serialize)]
struct GeneratedIdentity {
    identity: String,
    public_key_b64: String,
    signer_json: String,
}

#[derive(Serialize)]
struct GeneratedKeyPackage {
    state_json: String,
    key_package_b64: String,
    hash_ref_b64: String,
    ciphersuite: String,
}

#[derive(Serialize)]
struct GroupResult {
    state_json: String,
    group_id_b64: String,
}

#[derive(Serialize)]
struct AddMemberResult {
    state_json: String,
    commit_b64: String,
    welcome_b64: String,
}

#[derive(Serialize)]
struct EncryptResult {
    state_json: String,
    ciphertext_b64: String,
}

#[derive(Serialize)]
struct DecryptResult {
    state_json: String,
    kind: String,
    plaintext_b64: Option<String>,
}

#[derive(Serialize)]
struct UpdateResult {
    state_json: String,
    commit_b64: String,
}

#[derive(Serialize)]
struct ErrorPayload {
    error: String,
}

fn load_provider(state_json: &str) -> Result<OpenMlsRustCrypto, String> {
    let provider = OpenMlsRustCrypto::default();
    if !state_json.trim().is_empty() {
        let pairs: Vec<(String, String)> =
            serde_json::from_str(state_json).map_err(|e| format!("Invalid state_json: {e}"))?;
        let mut values = provider
            .storage()
            .values
            .write()
            .map_err(|_| "Storage lock poisoned".to_string())?;
        for (k_b64, v_b64) in pairs {
            let k = B64.decode(k_b64).map_err(|e| format!("Invalid state key: {e}"))?;
            let v = B64.decode(v_b64).map_err(|e| format!("Invalid state value: {e}"))?;
            values.insert(k, v);
        }
    }
    Ok(provider)
}

fn dump_provider(provider: &OpenMlsRustCrypto) -> Result<String, String> {
    let values = provider
        .storage()
        .values
        .read()
        .map_err(|_| "Storage lock poisoned".to_string())?;
    let pairs: Vec<(String, String)> = values
        .iter()
        .map(|(k, v)| (B64.encode(k), B64.encode(v)))
        .collect();
    serde_json::to_string(&pairs).map_err(|e| format!("Failed to serialize state: {e}"))
}

fn load_signer(signer_json: &str) -> Result<SignatureKeyPair, String> {
    serde_json::from_str(signer_json).map_err(|e| format!("Invalid signer_json: {e}"))
}

fn load_group(provider: &OpenMlsRustCrypto, group_id_b64: &str) -> Result<MlsGroup, String> {
    let gid_bytes = B64
        .decode(group_id_b64)
        .map_err(|e| format!("Invalid group_id_b64: {e}"))?;
    let group_id = GroupId::from_slice(&gid_bytes);
    MlsGroup::load(provider.storage(), &group_id)
        .map_err(|e| format!("Failed to load group: {e:?}"))?
        .ok_or_else(|| "Group not found".to_string())
}

pub fn generate_identity_json(identity: &str) -> Result<String, String> {
    let signer = SignatureKeyPair::new(CIPHERSUITE.signature_algorithm())
        .map_err(|e| format!("Failed to generate signing key: {e:?}"))?;
    let signer_json = serde_json::to_string(&signer)
        .map_err(|e| format!("Failed to serialize signer: {e}"))?;

    let result = GeneratedIdentity {
        identity: identity.to_string(),
        public_key_b64: B64.encode(signer.public()),
        signer_json,
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn create_key_package_json(
    state_json: &str,
    identity: &str,
    signer_json: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let signer = load_signer(signer_json)?;

    let credential = BasicCredential::new(identity.as_bytes().to_vec());
    let credential_with_key = CredentialWithKey {
        credential: credential.into(),
        signature_key: signer.public().to_vec().into(),
    };

    let bundle = KeyPackage::builder()
        .build(CIPHERSUITE, &provider, &signer, credential_with_key)
        .map_err(|e| format!("Failed to build KeyPackage: {e:?}"))?;

    let kp_bytes = bundle
        .key_package()
        .tls_serialize_detached()
        .map_err(|e| format!("TLS serialize error: {e:?}"))?;
    let hash_ref = bundle
        .key_package()
        .hash_ref(provider.crypto())
        .map_err(|e| format!("HashRef error: {e:?}"))?;

    let result = GeneratedKeyPackage {
        state_json: dump_provider(&provider)?,
        key_package_b64: B64.encode(&kp_bytes),
        hash_ref_b64: B64.encode(hash_ref.as_slice()),
        ciphersuite: format!("{CIPHERSUITE:?}"),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn create_group_json(
    state_json: &str,
    identity: &str,
    signer_json: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let signer = load_signer(signer_json)?;

    let credential = BasicCredential::new(identity.as_bytes().to_vec());
    let credential_with_key = CredentialWithKey {
        credential: credential.into(),
        signature_key: signer.public().to_vec().into(),
    };

    let config = MlsGroupCreateConfig::builder()
        .ciphersuite(CIPHERSUITE)
        .use_ratchet_tree_extension(true)
        .build();

    let group = MlsGroup::new(&provider, &signer, &config, credential_with_key)
        .map_err(|e| format!("Failed to create group: {e:?}"))?;

    let result = GroupResult {
        state_json: dump_provider(&provider)?,
        group_id_b64: B64.encode(group.group_id().as_slice()),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn add_member_json(
    state_json: &str,
    group_id_b64: &str,
    signer_json: &str,
    key_package_b64: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let signer = load_signer(signer_json)?;
    let mut group = load_group(&provider, group_id_b64)?;

    let kp_bytes = B64
        .decode(key_package_b64)
        .map_err(|e| format!("Invalid key_package_b64: {e}"))?;
    let kp_in = KeyPackageIn::tls_deserialize_exact(&kp_bytes)
        .map_err(|e| format!("Invalid KeyPackage TLS encoding: {e:?}"))?;
    let kp = kp_in
        .validate(provider.crypto(), ProtocolVersion::Mls10)
        .map_err(|e| format!("Invalid KeyPackage: {e:?}"))?;

    let (commit_out, welcome_out, _group_info) = group
        .add_members(&provider, &signer, &[kp])
        .map_err(|e| format!("Failed to add member: {e:?}"))?;
    group
        .merge_pending_commit(&provider)
        .map_err(|e| format!("Failed to merge pending commit: {e:?}"))?;

    let commit_bytes = commit_out
        .to_bytes()
        .map_err(|e| format!("Failed to serialize commit: {e:?}"))?;
    let welcome_bytes = welcome_out
        .to_bytes()
        .map_err(|e| format!("Failed to serialize welcome: {e:?}"))?;

    let result = AddMemberResult {
        state_json: dump_provider(&provider)?,
        commit_b64: B64.encode(&commit_bytes),
        welcome_b64: B64.encode(&welcome_bytes),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn process_welcome_json(state_json: &str, welcome_b64: &str) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let welcome_bytes = B64
        .decode(welcome_b64)
        .map_err(|e| format!("Invalid welcome_b64: {e}"))?;
    let msg_in = MlsMessageIn::tls_deserialize_exact(&welcome_bytes)
        .map_err(|e| format!("Invalid Welcome TLS encoding: {e:?}"))?;

    let welcome = match msg_in.extract() {
        MlsMessageBodyIn::Welcome(w) => w,
        _ => return Err("Message is not a Welcome".to_string()),
    };

    let join_config = MlsGroupJoinConfig::builder()
        .use_ratchet_tree_extension(true)
        .build();
    let staged = StagedWelcome::new_from_welcome(&provider, &join_config, welcome, None)
        .map_err(|e| format!("Failed to stage Welcome: {e:?}"))?;
    let group = staged
        .into_group(&provider)
        .map_err(|e| format!("Failed to join group from Welcome: {e:?}"))?;

    let result = GroupResult {
        state_json: dump_provider(&provider)?,
        group_id_b64: B64.encode(group.group_id().as_slice()),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn encrypt_message_json(
    state_json: &str,
    group_id_b64: &str,
    signer_json: &str,
    plaintext_b64: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let signer = load_signer(signer_json)?;
    let mut group = load_group(&provider, group_id_b64)?;

    let plaintext = B64
        .decode(plaintext_b64)
        .map_err(|e| format!("Invalid plaintext_b64: {e}"))?;
    let msg_out = group
        .create_message(&provider, &signer, &plaintext)
        .map_err(|e| format!("Failed to encrypt message: {e:?}"))?;
    let msg_bytes = msg_out
        .to_bytes()
        .map_err(|e| format!("Failed to serialize message: {e:?}"))?;

    let result = EncryptResult {
        state_json: dump_provider(&provider)?,
        ciphertext_b64: B64.encode(&msg_bytes),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn decrypt_message_json(
    state_json: &str,
    group_id_b64: &str,
    message_b64: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let mut group = load_group(&provider, group_id_b64)?;

    let msg_bytes = B64
        .decode(message_b64)
        .map_err(|e| format!("Invalid message_b64: {e}"))?;
    let msg_in = MlsMessageIn::tls_deserialize_exact(&msg_bytes)
        .map_err(|e| format!("Invalid MLS message TLS encoding: {e:?}"))?;
    let protocol_msg = msg_in
        .try_into_protocol_message()
        .map_err(|e| format!("Not a protocol message: {e:?}"))?;

    let processed = group
        .process_message(&provider, protocol_msg)
        .map_err(|e| format!("Failed to process message: {e:?}"))?;

    let (kind, plaintext_b64) = match processed.into_content() {
        ProcessedMessageContent::ApplicationMessage(app_msg) => {
            ("application".to_string(), Some(B64.encode(app_msg.into_bytes())))
        }
        ProcessedMessageContent::StagedCommitMessage(staged_commit) => {
            group
                .merge_staged_commit(&provider, *staged_commit)
                .map_err(|e| format!("Failed to merge commit: {e:?}"))?;
            ("commit".to_string(), None)
        }
        ProcessedMessageContent::ProposalMessage(proposal) => {
            group
                .store_pending_proposal(provider.storage(), *proposal)
                .map_err(|e| format!("Failed to store proposal: {e:?}"))?;
            ("proposal".to_string(), None)
        }
        ProcessedMessageContent::ExternalJoinProposalMessage(_) => {
            return Err("External join proposals are not supported".to_string());
        }
    };

    let result = DecryptResult {
        state_json: dump_provider(&provider)?,
        kind,
        plaintext_b64,
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

pub fn commit_update_json(
    state_json: &str,
    group_id_b64: &str,
    signer_json: &str,
) -> Result<String, String> {
    let provider = load_provider(state_json)?;
    let signer = load_signer(signer_json)?;
    let mut group = load_group(&provider, group_id_b64)?;

    let commit_bundle = group
        .self_update(&provider, &signer, LeafNodeParameters::default())
        .map_err(|e| format!("Failed to self_update: {e:?}"))?;
    group
        .merge_pending_commit(&provider)
        .map_err(|e| format!("Failed to merge self_update commit: {e:?}"))?;

    let commit_bytes = commit_bundle
        .into_commit()
        .to_bytes()
        .map_err(|e| format!("Failed to serialize commit: {e:?}"))?;

    let result = UpdateResult {
        state_json: dump_provider(&provider)?,
        commit_b64: B64.encode(&commit_bytes),
    };
    serde_json::to_string(&result).map_err(|e| format!("Serialization error: {e}"))
}

fn to_c_string(s: String) -> *mut c_char {
    CString::new(s)
        .unwrap_or_else(|_| CString::new("{\"error\":\"interior nul byte\"}").unwrap())
        .into_raw()
}

fn err_json(msg: String) -> *mut c_char {
    let payload = serde_json::to_string(&ErrorPayload { error: msg })
        .unwrap_or_else(|_| "{\"error\":\"serialization failed\"}".to_string());
    to_c_string(payload)
}

fn c_str<'a>(ptr: *const c_char) -> Result<String, String> {
    if ptr.is_null() {
        return Err("null pointer passed".to_string());
    }
    Ok(unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned())
}

fn c_result(res: Result<String, String>) -> *mut c_char {
    match res {
        Ok(json) => to_c_string(json),
        Err(e) => err_json(e),
    }
}

#[no_mangle]
pub extern "C" fn openmls_generate_identity(identity_ptr: *const c_char) -> *mut c_char {
    c_result(c_str(identity_ptr).and_then(|id| generate_identity_json(&id)))
}

#[no_mangle]
pub extern "C" fn openmls_create_key_package(
    state_json_ptr: *const c_char,
    identity_ptr: *const c_char,
    signer_json_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        create_key_package_json(
            &c_str(state_json_ptr)?,
            &c_str(identity_ptr)?,
            &c_str(signer_json_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_create_group(
    state_json_ptr: *const c_char,
    identity_ptr: *const c_char,
    signer_json_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        create_group_json(
            &c_str(state_json_ptr)?,
            &c_str(identity_ptr)?,
            &c_str(signer_json_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_add_member(
    state_json_ptr: *const c_char,
    group_id_b64_ptr: *const c_char,
    signer_json_ptr: *const c_char,
    key_package_b64_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        add_member_json(
            &c_str(state_json_ptr)?,
            &c_str(group_id_b64_ptr)?,
            &c_str(signer_json_ptr)?,
            &c_str(key_package_b64_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_process_welcome(
    state_json_ptr: *const c_char,
    welcome_b64_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        process_welcome_json(&c_str(state_json_ptr)?, &c_str(welcome_b64_ptr)?)
    })())
}

#[no_mangle]
pub extern "C" fn openmls_encrypt_message(
    state_json_ptr: *const c_char,
    group_id_b64_ptr: *const c_char,
    signer_json_ptr: *const c_char,
    plaintext_b64_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        encrypt_message_json(
            &c_str(state_json_ptr)?,
            &c_str(group_id_b64_ptr)?,
            &c_str(signer_json_ptr)?,
            &c_str(plaintext_b64_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_decrypt_message(
    state_json_ptr: *const c_char,
    group_id_b64_ptr: *const c_char,
    message_b64_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        decrypt_message_json(
            &c_str(state_json_ptr)?,
            &c_str(group_id_b64_ptr)?,
            &c_str(message_b64_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_commit_update(
    state_json_ptr: *const c_char,
    group_id_b64_ptr: *const c_char,
    signer_json_ptr: *const c_char,
) -> *mut c_char {
    c_result((|| {
        commit_update_json(
            &c_str(state_json_ptr)?,
            &c_str(group_id_b64_ptr)?,
            &c_str(signer_json_ptr)?,
        )
    })())
}

#[no_mangle]
pub extern "C" fn openmls_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        unsafe {
            drop(CString::from_raw(ptr));
        }
    }
}

#[cfg(target_os = "android")]
mod android_jni {
    use super::*;
    use jni::objects::{JClass, JString};
    use jni::sys::jstring;
    use jni::JNIEnv;

    fn jstr(env: &mut JNIEnv, s: &JString) -> Result<String, String> {
        env.get_string(s)
            .map(|v| v.into())
            .map_err(|e| format!("Invalid JNI string: {e}"))
    }

    fn jstring_result(env: &mut JNIEnv, res: Result<String, String>) -> jstring {
        let out = match res {
            Ok(json) => json,
            Err(e) => serde_json::to_string(&ErrorPayload { error: e })
                .unwrap_or_else(|_| "{\"error\":\"serialization failed\"}".to_string()),
        };
        env.new_string(out)
            .map(|s| s.into_raw())
            .unwrap_or(std::ptr::null_mut())
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeGenerateIdentity(
        mut env: JNIEnv,
        _class: JClass,
        identity: JString,
    ) -> jstring {
        let res = jstr(&mut env, &identity).and_then(|id| generate_identity_json(&id));
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeCreateKeyPackage(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        identity: JString,
        signer_json: JString,
    ) -> jstring {
        let res = (|| {
            create_key_package_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &identity)?,
                &jstr(&mut env, &signer_json)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeCreateGroup(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        identity: JString,
        signer_json: JString,
    ) -> jstring {
        let res = (|| {
            create_group_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &identity)?,
                &jstr(&mut env, &signer_json)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeAddMember(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        group_id_b64: JString,
        signer_json: JString,
        key_package_b64: JString,
    ) -> jstring {
        let res = (|| {
            add_member_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &group_id_b64)?,
                &jstr(&mut env, &signer_json)?,
                &jstr(&mut env, &key_package_b64)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeProcessWelcome(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        welcome_b64: JString,
    ) -> jstring {
        let res = (|| {
            process_welcome_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &welcome_b64)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeEncryptMessage(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        group_id_b64: JString,
        signer_json: JString,
        plaintext_b64: JString,
    ) -> jstring {
        let res = (|| {
            encrypt_message_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &group_id_b64)?,
                &jstr(&mut env, &signer_json)?,
                &jstr(&mut env, &plaintext_b64)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeDecryptMessage(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        group_id_b64: JString,
        message_b64: JString,
    ) -> jstring {
        let res = (|| {
            decrypt_message_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &group_id_b64)?,
                &jstr(&mut env, &message_b64)?,
            )
        })();
        jstring_result(&mut env, res)
    }

    #[no_mangle]
    pub extern "system" fn Java_expo_modules_openmlsnative_OpenmlsNativeModule_nativeCommitUpdate(
        mut env: JNIEnv,
        _class: JClass,
        state_json: JString,
        group_id_b64: JString,
        signer_json: JString,
    ) -> jstring {
        let res = (|| {
            commit_update_json(
                &jstr(&mut env, &state_json)?,
                &jstr(&mut env, &group_id_b64)?,
                &jstr(&mut env, &signer_json)?,
            )
        })();
        jstring_result(&mut env, res)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn full_two_user_mls_flow() {
        // 1. Alice and Bob generate identities
        let alice_id: Value =
            serde_json::from_str(&generate_identity_json("alice").unwrap()).unwrap();
        let alice_signer = alice_id["signer_json"].as_str().unwrap();

        let bob_id: Value = serde_json::from_str(&generate_identity_json("bob").unwrap()).unwrap();
        let bob_signer = bob_id["signer_json"].as_str().unwrap();

        // 2. Bob generates a KeyPackage (persisting its private keys in bob_state)
        let bob_kp: Value =
            serde_json::from_str(&create_key_package_json("", "bob", bob_signer).unwrap())
                .unwrap();
        let mut bob_state = bob_kp["state_json"].as_str().unwrap().to_string();
        let bob_kp_b64 = bob_kp["key_package_b64"].as_str().unwrap();

        // 3. Alice creates a group and adds Bob
        let alice_grp: Value =
            serde_json::from_str(&create_group_json("", "alice", alice_signer).unwrap()).unwrap();
        let mut alice_state = alice_grp["state_json"].as_str().unwrap().to_string();
        let group_id_b64 = alice_grp["group_id_b64"].as_str().unwrap();

        let add_res: Value = serde_json::from_str(
            &add_member_json(&alice_state, group_id_b64, alice_signer, bob_kp_b64).unwrap(),
        )
        .unwrap();
        alice_state = add_res["state_json"].as_str().unwrap().to_string();
        let welcome_b64 = add_res["welcome_b64"].as_str().unwrap();

        // 4. Bob joins from Welcome
        let bob_join: Value =
            serde_json::from_str(&process_welcome_json(&bob_state, welcome_b64).unwrap()).unwrap();
        bob_state = bob_join["state_json"].as_str().unwrap().to_string();
        assert_eq!(bob_join["group_id_b64"].as_str().unwrap(), group_id_b64);

        // 5. Alice encrypts a task payload, Bob decrypts it
        let pt1 = B64.encode(b"secret-task-1");
        let enc1: Value = serde_json::from_str(
            &encrypt_message_json(&alice_state, group_id_b64, alice_signer, &pt1).unwrap(),
        )
        .unwrap();
        alice_state = enc1["state_json"].as_str().unwrap().to_string();

        let dec1: Value = serde_json::from_str(
            &decrypt_message_json(
                &bob_state,
                group_id_b64,
                enc1["ciphertext_b64"].as_str().unwrap(),
            )
            .unwrap(),
        )
        .unwrap();
        bob_state = dec1["state_json"].as_str().unwrap().to_string();
        assert_eq!(dec1["kind"], "application");
        assert_eq!(dec1["plaintext_b64"].as_str().unwrap(), pt1);

        // 6. Bob self-heals (commit_update), Alice processes the commit
        let upd: Value = serde_json::from_str(
            &commit_update_json(&bob_state, group_id_b64, bob_signer).unwrap(),
        )
        .unwrap();
        bob_state = upd["state_json"].as_str().unwrap().to_string();

        let dec_commit: Value = serde_json::from_str(
            &decrypt_message_json(
                &alice_state,
                group_id_b64,
                upd["commit_b64"].as_str().unwrap(),
            )
            .unwrap(),
        )
        .unwrap();
        alice_state = dec_commit["state_json"].as_str().unwrap().to_string();
        assert_eq!(dec_commit["kind"], "commit");

        // 7. Bob encrypts after epoch update, Alice decrypts it
        let pt2 = B64.encode(b"task-completed");
        let enc2: Value = serde_json::from_str(
            &encrypt_message_json(&bob_state, group_id_b64, bob_signer, &pt2).unwrap(),
        )
        .unwrap();
        let dec2: Value = serde_json::from_str(
            &decrypt_message_json(
                &alice_state,
                group_id_b64,
                enc2["ciphertext_b64"].as_str().unwrap(),
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(dec2["kind"], "application");
        assert_eq!(dec2["plaintext_b64"].as_str().unwrap(), pt2);
    }
}
