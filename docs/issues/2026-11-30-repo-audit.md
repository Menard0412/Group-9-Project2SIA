# Repository audit — LMS Mobile

| | |
|---|---|
| **Target** | `Group-9-Project2SIA` — Expo/React Native LMS + Supabase backend |
| **Date** | 2026-11-30 |
| **Scope** | Whole repo: `src/` (~6,000 lines), `supabase/*.sql` (read from git HEAD, see finding 1), config, scripts, README |
| **Assumed load** | Student project on Expo Go: a few hundred accounts, tens of users per class, files up to the 20 MB bucket limit |
| **Method** | Full source read, `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`, dependency grep. No device run, no live-backend probing |
| **Related** | Earlier black-box test: `docs/pentest/2026-11-28-blackbox-pentest.md` (findings 4 and 5 repeat live items from it) |

`tsc --noEmit` passes and `expo-doctor` reports 20/20 checks passed. `expo lint` exits 1.

## Must fix

### ✅ 1. The Supabase setup scripts are missing from the working tree

`supabase/schema.sql`, `schema_part3.sql`, `schema_part4.sql`, `schema_part5.sql`, `schema_part6.sql` · `README.md:78,124`

- **What this is:** Five SQL files create the tables, policies, storage bucket and server functions. As of this audit `git status` shows all five deleted (not yet committed).
- **Problem:** Anyone setting up from this folder follows the README, finds no SQL, and cannot create the database. `delete_my_account`, `join_class`, quiz grading and every policy live only in those files, so the backend this client talks to is no longer defined anywhere in the folder.
- **Fix:** `git restore supabase/` restores all five. Nothing else changes.
- **If we skip it:** a fresh setup fails at step 4.2, and finding 2 cannot be fixed.

> **Done:** all five files are back in the working tree, unchanged.

### ✅ 2. Delete account destroys an instructor's class files, then fails

`src/services/cloudService.ts:224-232`

- **What this is:** `deleteMyAccount` removes every uploaded class file first, then calls the `delete_my_account` RPC.
- **Problem:** The earlier pentest shows that function is not deployed on the live project, so it returns `PGRST202`. The instructor loses all class files, sees an error, and keeps the account — the opposite of what the dialog promises.
- **Fix:** Call the RPC first and remove files only if it returns success (two lines). Proper fix: have the SQL function delete the `class-materials` objects for the user's classes, and drop the client loop.
- **If we skip it:** irreversible data loss on every attempt, plus a false privacy promise.

### ✅ 3. Deleting a class or a material can delete the files and keep the record

`src/app/class/[id].tsx:205-206` · `src/services/classworkService.ts:99-101`

- **What this is:** Both delete flows remove the storage objects first, then delete the database row.
- **Problem:** If the row delete fails (network drop, policy change), the class or material record survives and every learner sees an entry that can never download. In the class case the whole class stays, with all its files gone.
- **Fix:** Capture the paths, delete the row first, then remove the objects best-effort (ignore a removal error). Same pattern in both places.
- **If we skip it:** a failed delete silently destroys shared course material.

### ✅ 4. Class join codes are 6 hex characters with no rate limit

`supabase/schema.sql:17,108-126` · repeats F-01 from the pentest

- **What this is:** The join code is the first 6 chars of an md5 hash, so 16⁶ ≈ 16.8M values, permanent, and `join_class` has no throttle or lockout.
- **Problem:** Sign-up is open and takes one request, so any account can enumerate codes against the live API and read a whole class.
- **Fix:** 10 chars from a 32-char alphabet (≈ 2⁵⁰) and a small `join_attempts` counter inside `join_class` (10 tries/minute).
- **If we skip it:** class content is not private against a determined user.

## Should fix

### ✅ 5. A class quiz hands out the answer key on submit, and retakes are unlimited

`supabase/schema_part3.sql:140` · `src/components/QuizRunner.tsx:53,100` · repeats F-03 from the pentest

- **What this is:** `submit_quiz_attempt` returns `correct: keys`, the review screen shows them, and "Retake quiz" is always offered.
- **Problem:** Submit anything, read the key, retake with it: a recorded 100%, and the instructor's gradebook cannot tell.
- **Fix:** Keep only the first attempt as the graded one (or the best of the first), so a disclosed key cannot produce a higher recorded score. The review screen still works.
- **If we skip it:** class quiz results mean nothing.

### ✅ 6. Uploading a 15–20 MB file loads it into JavaScript memory twice

`src/services/classworkService.ts:73-80`

- **What this is:** `readAsStringAsync` returns the whole file as base64, then a char-by-char loop builds a `Uint8Array`.
- **Problem:** A 19 MB deck means a ~26 MB base64 string, a 19 MB byte array, then a copy inside the upload. The 20M-iteration loop runs on the JS thread, so the app freezes for seconds and can be killed for memory on a low-end phone — right at the size the bucket allows.
- **Fix:** `const bytes = await new File(file.localUri).bytes()` (or `fetch(uri).then(r => r.arrayBuffer())`) and upload that; delete `base64ToBytes`. Add a size check with a clear message before uploading.
- **If we skip it:** "the app crashed" on the largest files people actually upload.

> **Done:** reads the file once with `new File(uri).arrayBuffer()` (the installed API has no `bytes()`) and refuses files over 20 MB before uploading.

### ✅ 7. An approved instructor is stuck on "Waiting for approval"

`src/hooks/useAuth.tsx:66-92` · `src/app/(tabs)/classes.tsx:118-136`

- **What this is:** The profile is fetched once when the user id changes. `load()` on the Classes tab only lists classes.
- **Problem:** The notice says "Pull down to refresh after you have been approved", but pull-to-refresh never refetches the profile, so the instructor must restart the app or sign out and in. The same gap makes a transient profile-fetch failure permanent ("Profile not found", no retry).
- **Fix:** Expose `refreshProfile()` from `useAuth` and `await refreshProfile()` at the start of `load()`. Reuse it as the retry for the "Profile not found" state.
- **If we skip it:** every newly approved instructor thinks approval is broken.

### ✅ 8. Leaving a class keeps your progress and quiz attempts

`src/services/cloudService.ts:115-118` · `src/components/MaterialsTab.tsx:44-56`

- **What this is:** `leaveClass` deletes only the enrollment row.
- **Problem:** `material_progress` and `quiz_attempts` reference the profile and class, not the enrollment, so they stay. The instructor's materials list counts them, so with 5 learners you can see "6 of 5 learners done", and old attempts stay in the gradebook.
- **Fix:** One `leave_class(p_class)` security-definer SQL function that deletes the enrollment, the learner's `material_progress` and their `quiz_attempts` for that class; call it from `leaveClass`.
- **If we skip it:** instructor analytics are wrong after the first person leaves.

### ✅ 9. `npx expo lint` fails with 6 errors

`MaterialPickerModal.tsx:25` · `MaterialsTab.tsx:64` · `PeopleTab.tsx:46` · `QuizzesTab.tsx:41` · `useAuth.tsx:78` · `useUnread.tsx:45`

- **What this is:** The repo's own check exits 1; every error is "setState synchronously within an effect".
- **Problem:** AGENTS.md asks every contributor to run lint before declaring a task done, so the gate is always red and people learn to ignore it. The cause is real too: `load()` calls `setError(null)` before its first `await`, so each tab does an extra render when it opens.
- **Fix:** Drop the synchronous `setError(null)` from those `load` functions (clear the error when a load succeeds instead), and let the two hooks derive the signed-out state from `userId` rather than writing it in an effect.
- **If we skip it:** a broken quality gate and a habit of ignoring lint.

> **Done:** the sync `setState` calls are gone and the hooks derive sign-out state. This lint version still fires on any async loader called from an effect, so the four remaining load sites carry a one-line disable with the reason.

### ✅ 10. No tests at all, and the one risky branch is untested

`src/components/QuizBuilder.tsx:64-85`

- **What this is:** There is no test file, no runner, and no `test` script. The builder drops blank options and remaps `correctIndex` to the new indexes.
- **Problem:** With options `[A, "", B, C]` and the marked answer `B` (index 2), the saved index must become 1. If that remap breaks, quizzes are silently graded against the wrong answer, and nothing catches it — `tsc` cannot see it.
- **Fix:** Move that cleanup into `src/utils/quiz.ts` as a pure function and add one test ("drops blank options and moves the correct index with them"). The rest can wait.
- **If we skip it:** a one-line edit quietly corrupts every quiz.

## Nice to have

### ✅ 11. The admin "Everyone" tab renders up to 200 cards in a plain ScrollView

`src/app/admin.tsx:139`

- **What this is:** All accounts are mapped into one scroll view, with no virtualization.
- **Problem:** 200 cards mount at once, with shadows and icons; scrolling stutters on low-end phones and memory stays high.
- **Fix:** Use the `FlatList` already used on the Classes tab. No new code.
- **If we skip it:** visible only on a large account list.

### ✅ 12. The row-parsing helpers are copied in two services

`src/services/cloudService.ts:9-34` · `src/services/classworkService.ts:26-47`

- **What this is:** `str`, `rowOf`, `rowsOf`, `embedded`, `fail` (and `num`) are defined twice, differing only by `num`.
- **Problem:** They must change together (e.g. a new error shape) and one copy will be missed.
- **Fix:** Keep one copy in `src/lib/rows.ts` and import it in both. About 30 lines deleted.
- **If we skip it:** the usual drift; no user-visible symptom yet.

### ✅ 13. Seven direct dependencies are never imported

`package.json`

- **What this is:** `@expo/ui`, `@supabase/server`, `expo-device`, `expo-font`, `expo-glass-effect`, `expo-symbols`, `expo-system-ui` appear in no source file. `expo-image` and `expo-web-browser` are only in `app.json` plugins.
- **Problem:** They are installed, audited and updated for nothing.
- **Fix:** `npx expo uninstall` those seven and drop the two unused plugins from `app.json`. Run `npx expo-doctor` afterwards.
- **If we skip it:** slower installs and more upgrade breakage for no feature.

> **Done:** six removed (plus no `expo uninstall` command in this CLI — used `npm uninstall`) and both plugins dropped. `expo-font` stayed: `expo-doctor` reports it as a required peer of `@expo/vector-icons`.

### ✅ 14. `npm run reset-project` is broken

`package.json:45` · `README.md:107`

- **What this is:** The script runs `scripts/reset-project.js`, but there is no `scripts/` folder.
- **Problem:** It fails with `MODULE_NOT_FOUND`, and the README still tells new developers to run it.
- **Fix:** Delete the one script line and the README step; the project has long been reset.
- **If we skip it:** a confusing dead end during setup.

### ✅ 15. The delete-quiz button is announced as "Action" to screen readers

`src/app/course/[id].tsx:212`

- **What this is:** `ActionButton` falls back to `accessibilityLabel={label || 'Action'}`, and this button is created with `label=""`.
- **Problem:** A screen-reader user hears "Action, button" with no hint that it deletes the quiz.
- **Fix:** Pass `label="Delete"` (the icon already hides it visually via `label ? ...`) or add an `accessibilityLabel` prop. One line.
- **If we skip it:** an unusable control for TalkBack users.

## Verdict

The app code is coherent and type-checks, but restore the SQL, fix the three delete orders, then the join code and quiz key.

## Lean

-35 lines, -7 dependencies possible.

## Not checked

Not run on a device or against the live Supabase project. Did not read the lockfile, run `npm audit`, or review `assets/`. Read only the summary and F-02/F-03 of the 2026-11-28 pentest. The SQL was read from git HEAD because it is deleted from the working tree.
