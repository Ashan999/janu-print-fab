# Janu Print FAB — Visual Category Upgrade (Updated)

This ZIP is a separate integration package for the current React + Vite + Tailwind + Supabase
project. It is intended to be added with Copilot, without overwriting the live project.

Contents:
- `supabase/001_visual_categories_migration.sql` — additive SQL migration.
- `src/lib/visualCategories.js` — category queries and image upload helper.
- `src/components/categories/CategoryVisual.jsx` — visual category card and SVG fallback.
- `src/components/categories/AdminVisualCategoryManager.jsx` — admin two-level manager.
- `src/components/categories/CustomerVisualCategoryFilter.jsx` — customer visual filter.
- `copilot/INTEGRATION_PROMPT.md` — detailed project integration instructions.

Install:
1. Extract this ZIP.
2. Copy its `src` folder into the matching `src` folder in your project.
3. Run the SQL migration manually in Supabase SQL Editor before frontend integration is deployed.
4. Open `copilot/INTEGRATION_PROMPT.md` in Copilot and ask it to integrate the package into
   existing AdminDashboard.jsx, PrintGallery.jsx and translations.js.
5. Review every diff; do not accept unrelated rewrites.
6. Run `npm run build` and test existing workflows before committing.

Compatibility:
- Existing `shirt_type` remains unchanged because stock and pricing use it.
- Existing products default to `T-Shirts`.
- Existing category rows keep their IDs and labels; existing known shirt styles are linked
  under the T-Shirts main category.
- The package assumes `gallery-images` is a public bucket and current admin RLS permits writes.
- Existing RLS is not modified by the migration. Confirm public SELECT and admin-only writes.
- Deleting a main category deletes child styles via FK cascade but does not delete products.
  Reassign products first if they must remain visible.
- This package is an integration starter; Copilot must wire the components into existing
  forms and filtering logic as described. It does not replace the existing application files.
