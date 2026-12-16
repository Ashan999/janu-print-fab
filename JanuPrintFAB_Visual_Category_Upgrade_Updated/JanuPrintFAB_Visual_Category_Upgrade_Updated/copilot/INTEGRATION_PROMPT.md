# Copilot integration prompt — Janu Print FAB Visual Categories

Integrate this package into the existing project files. Re-open the current local files before editing.
Do not overwrite the project with a demo. Do not remove or regress any existing features.

Verified source locations in GitHub main:
- `src/pages/AdminDashboard.jsx`: audience manager, old Product Categories & Styles section,
  Add Gallery T-Shirt form and Gallery Quick-Add modal.
- `src/pages/PrintGallery.jsx`: loads `category_settings`, uses `activeShirtTypes`,
  `selectedShirtType`, existing search/audience/stock/pricing/cart/wishlist/pagination.
- `src/i18n/translations.js`: EN and Sinhala dictionaries.
- `src/lib/supabase.js`: shared Supabase client.
- Supabase Storage bucket: `gallery-images`.

## Add package files
Copy the provided `src/lib/visualCategories.js` and all files under
`src/components/categories/` into matching local paths.

## AdminDashboard.jsx
1. Import and render `AdminVisualCategoryManager` in place of ONLY the old
   "Product Categories & Styles" section.
2. Preserve Audience Categories (Male/Female/Kids) and T-shirt colors exactly.
3. Add `mainCategory` state defaulting to `T-Shirts`; load it from `product.main_category`
   while editing. Legacy missing values default to `T-Shirts`.
4. In both normal Add/Edit Gallery T-Shirt form and Gallery Quick-Add modal add a
   Main Category selector populated from active `main_category` rows.
5. Filter the style selector to active `shirt_type` rows whose `parent_id` is the selected
   main category ID. On main category change reset style to first available style or blank.
6. Persist `main_category: selectedMainCategory.label` in all product insert/update paths,
   including quick-add and bulk upload (bulk default T-Shirts).
7. Keep `shirt_type` untouched: current stock and central pricing depend on it.
8. Preserve all tabs, form validation, upload handling, product image handling, pricing,
   stock, delivery, orders, analytics and existing state logic.

## PrintGallery.jsx
1. Import `CustomerVisualCategoryFilter`.
2. Add `selectedMainCategory` state default `'All'`; retain `selectedShirtType` as child style.
3. Keep existing category query and store all category rows.
4. Replace only the existing style pill UI with the visual filter component. Wire existing
   search and audience state to the component; if audience state currently lives elsewhere,
   pass the current state and setter rather than creating a duplicate.
5. Reset `selectedShirtType` to `'All'` whenever the main category changes.
6. Apply product visibility filtering before pagination:
   - A product must belong to an active main category.
   - Legacy `main_category` NULL/empty means T-Shirts.
   - If selected main category is not All, match by main category label.
   - If selected style is not All, match `shirt_type`.
   - A product with a style that is inactive or no longer exists under its main category
     must be hidden from customer view.
   - OFF/deleted main categories hide their products.
7. Keep product audience, search, stock, price, cart, wishlist, modal, image viewer,
   and pagination logic intact. Counts should reflect currently available active products.

## Product/category data safety
- Product `main_category` is stored as text label for compatibility; `shirt_type` remains
  the existing style string used by pricing and stock.
- Do not delete or rename existing shirt_type rows.
- Main category deletion cascades child style rows; it does not delete products.
  Reassign products before deleting a main category if they should remain visible.
- Do not weaken RLS. Public may read categories; only admins may insert/update/delete.

## translations.js
Add equivalent keys to BOTH `en` and `si` dictionaries:
`filter.mainCategory`, `filter.subCategory`, `filter.allStyles`, `filter.designCount`,
`category.addMain`, `category.addStyle`, `category.subtitle`, `category.uploadImage`,
`category.deleteConfirm`, `category.noStyles`.
Use natural Sinhala for Sinhala values and preserve all existing keys.

## Validation
- Run `npm run build`.
- Test old products, category ON/OFF, child ON/OFF, image uploads, Add/Edit, quick-add,
  bulk upload, stock, pricing, orders, audience filter, EN/සිංහල, PWA.
- Do not run SQL automatically. Do not commit or push.
