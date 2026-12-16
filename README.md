# Party Post

A multilingual birthday invitation with a kitten mascot. The guest page lives at `/` and the authenticated dashboard at `/host`.

## Lovable Cloud

Import the project source into Lovable and enable its built-in backend. Apply the files in `supabase/migrations/` to the new project database, in filename order (`202612110001_party_post.sql`, `202612160001_venue_preference.sql`, then `202612160002_shared_results.sql`). The migration creates an empty guest list and editable event details.

Use the project’s public API URL for `VITE_SUPABASE_URL` and its publishable key for `VITE_SUPABASE_PUBLISHABLE_KEY`. The frontend also accepts `VITE_SUPABASE_ANON_KEY`. Keep privileged database and service-role credentials out of the frontend environment.

In the backend’s authentication settings, enable email/password login for the host. Create the host’s account and copy its user UUID. From a privileged SQL console, grant that account host access by replacing the placeholder below.

```sql
insert into party_private.hosts (user_id)
values ('<authenticated-host-user-uuid>'::uuid)
on conflict do nothing;
```

Guest access requires no authentication settings or guest accounts. Public sign-up can stay disabled. Build with `npm ci && npm run build`, serve `dist/` with SPA fallback for `/host`, and publish from the Lovable project.

## RSVP behavior

The shared URL creates a random guest token on the guest’s device. The database stores that token’s SHA-256 hash after the first successful reply. Afterward the guest can copy a private link to update the same RSVP from another browser. On a different device the shared URL starts a new guest identity. Personalized links issued by the host work across devices immediately. Anyone holding a private invitation link can reply for its guest.

PostgreSQL commits each reply before the guest sees its confirmation. Retrying a reply or guest import is idempotent. Only attending names are public. The private schema contains host membership, editable event details and guest records. Host functions require both an authenticated session and a host membership entry.

## Local development

Run Docker and the Supabase CLI, then run `supabase start` and `supabase migration up` from this folder. Copy `.env.example` to `.env.development.local` and set the public URL and public key from the local stack. Install dependencies and run `npm run dev`. To check a production build against the local database, run `npm run build -- --mode development`.

This checkout’s local guest preview uses port 5173 and the local database API uses port 55321. The local host login is stored in the owner-readable file `~/.local/share/party-post/local-host.json`. Cloud deployments require their own host account.
