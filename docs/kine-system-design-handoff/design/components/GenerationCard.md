The preview card for any generation (sheet variant, keyframe, shot take), `k-gen`: a 16:9 well, a StatusBadge for its state, the take count, title and metadata. States: waiting, submitting, generating (with elapsed time), downloading, ready, paused, failed, unknown. Failed adds a red border, a one-line reason and Retry; the selected take has `--selected`.

**You provide:** the state, a poster frame (video plays muted from a proxy on hover only), the take count, and for failures the provider's reason. The card exists before its job is submitted.

**Don't** show a spinner without elapsed time, or hide the reason for a failure.
