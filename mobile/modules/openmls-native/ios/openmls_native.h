#pragma once

#ifdef __cplusplus
extern "C" {
#endif

char *openmls_generate_identity(const char *identity_ptr);
char *openmls_create_key_package(const char *state_json_ptr, const char *identity_ptr, const char *signer_json_ptr);
char *openmls_create_group(const char *state_json_ptr, const char *identity_ptr, const char *signer_json_ptr);
char *openmls_add_member(const char *state_json_ptr, const char *group_id_b64_ptr, const char *signer_json_ptr, const char *key_package_b64_ptr);
char *openmls_process_welcome(const char *state_json_ptr, const char *welcome_b64_ptr);
char *openmls_encrypt_message(const char *state_json_ptr, const char *group_id_b64_ptr, const char *signer_json_ptr, const char *plaintext_b64_ptr);
char *openmls_decrypt_message(const char *state_json_ptr, const char *group_id_b64_ptr, const char *message_b64_ptr);
char *openmls_commit_update(const char *state_json_ptr, const char *group_id_b64_ptr, const char *signer_json_ptr);
void openmls_free_string(char *ptr);

#ifdef __cplusplus
}
#endif
