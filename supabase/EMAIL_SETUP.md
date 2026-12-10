# Brandnest email OTP setup

The app uses Supabase Auth to create and verify one-time codes. Resend delivers
those messages through Supabase's SMTP configuration; the app does not need a
Resend API key. These dashboard settings are required before the new sign-in
and sign-up forms will work.

1. Verify `brandnestcompany.site` in Resend and create a sending API key. Do not
   commit or share the key in the application or repository.
2. In the Supabase project, open **Authentication > Notifications > Email >
   SMTP Settings** and enable custom SMTP:
   - Sender email: `no-reply@brandnestcompany.site`
   - Sender name: `Brandnest`
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: the Resend API key
3. Enable email authentication and email confirmations in Supabase Auth. Set
   the Site URL to the deployed website URL.
4. In **Authentication > Email Templates**, paste the contents of
   [email-otp.html](templates/email-otp.html) into both **Confirm sign up**
   and **Magic link or OTP**. Set each subject to `Your Brandnest verification
   code`. Both templates must include `{{ .Token }}`; do not replace it with a
   literal code or add a magic link.
5. Adjust OTP expiration and email rate limits in Supabase as needed. Resend
   requests are subject to Supabase's rate limits; users can retry when allowed.
6. Test with a new email address and an existing account: request a code, check
   delivery, verify it, and confirm the appropriate dashboard opens. Also test
   an invalid code and resend. Use a real publicly reachable deployment; the
   template's logo points to the existing public Brandnest logo.

New users sign up without a password. Existing users retain any previously
configured Supabase password: changing the UI does not disable password-based
authentication through Supabase's API. Review your Supabase Auth configuration
and security requirements if OTP must be the only permitted authentication
method. Existing sessions are not revoked by this change.

References: [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless)
and [Resend SMTP setup](https://resend.com/docs/send-with-supabase-smtp).
