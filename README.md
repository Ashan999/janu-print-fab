# Janu Print | Fab

## Run locally

```sh
npm ci
npm run dev
```

The local Vite URL is `http://localhost:5173`.

## Configure Google sign-in

Google sign-in uses Supabase OAuth. The Google client secret must only be stored in the Supabase dashboard; never add it to this frontend or commit it to Git.

1. In Google Cloud Console, create or select a project and configure the OAuth consent screen (branding and audience). If the app is in Testing mode, add the Google accounts that need to test sign-in.
2. Open **Google Auth Platform → Clients** (or **APIs & Services → Credentials**) and create an **OAuth client ID** of type **Web application**.
3. Add the website origins under **Authorized JavaScript origins**:
   - `http://localhost:5173`
   - `http://127.0.0.1:5173` (if you open the local site using this address)
   - Your deployed website origin, for example `https://shop.example.com` (use the actual domain, with no path).
4. In Supabase, open **Authentication → Sign In / Providers → Google**. Enable Google and copy the displayed Supabase callback URL. It has this form:
   `https://vwgvankgqybuqnbbkalk.supabase.co/auth/v1/callback`
5. Add that exact callback URL to the Google OAuth client's **Authorized redirect URIs**. Copy the Google **Client ID** and **Client secret** into the Supabase Google provider settings, then save. Do not put either value in this repository.
6. In Supabase, open **Authentication → URL Configuration**:
   - Set **Site URL** to the deployed website origin.
   - Add `http://localhost:5173/**`, `http://127.0.0.1:5173/**` (if used), and the deployed website URL (for example `https://shop.example.com/**`) under **Redirect URLs**. Replace the example with the real production domain.
7. Test the **Continue with Google** button on both the local URL and the deployed site. The app redirects back to the current website origin after Google sign-in.

Google sign-in requires the Google provider credentials and matching redirect allowlists above; frontend code alone cannot enable the provider in Supabase.
