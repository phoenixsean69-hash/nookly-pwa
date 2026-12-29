import { NooklyError, reportError } from './errors';
import { prepareAvatar } from './avatarUpload';
import { account, databases, ID, Query, requireSetting, settings, storage } from './appwrite';
import { getCachedProfile, setCachedProfile } from './offline';
import type { NooklyUser, TenantType } from '../types';

const LAST_ACCOUNT = 'nookly-pwa:last-account';
// This marker is local to the Accommodation PWA. It is NOT an isolated
// Appwrite cookie: other web apps under the same origin/project can share it.
const PWA_ACCOUNT = 'nookly-accommodation:pwa-account-v1';

export function getPwaAccountId(): string | null {
  try { return localStorage.getItem(PWA_ACCOUNT); } catch { return null; }
}
function rememberPwaAccount(id: string): void {
  try { localStorage.setItem(PWA_ACCOUNT, id); } catch { /* Storage may be blocked. */ }
}
function forgetPwaAccount(): void {
  try { localStorage.removeItem(PWA_ACCOUNT); localStorage.removeItem(LAST_ACCOUNT); } catch { /* Optional. */ }
}
const errorCode = (error: unknown) => Number((error as { code?: unknown } | null)?.code);
const isUnauthenticated = (error: unknown) => [401, 403].includes(errorCode(error));


/** Appwrite's users.avatar attribute is a URL, so an empty string is invalid.
 * Use the same Appwrite initials service as the mobile application.
 */
function initialsAvatarUrl(name: string): string {
  const endpoint = requireSetting(settings.endpoint, 'VITE_APPWRITE_ENDPOINT').replace(/\/+$/, '');
  const project = requireSetting(settings.projectId, 'VITE_APPWRITE_PROJECT_ID');
  const url = new URL(`${endpoint}/avatars/initials`);
  url.searchParams.set('name', name || 'Nookly');
  url.searchParams.set('width', '200');
  url.searchParams.set('height', '200');
  url.searchParams.set('project', project);
  return url.toString();
}

export async function loadSession(expectedAccountId?: string): Promise<{ user: NooklyUser | null; offline: boolean }> {
  try {
    const auth = await account.get();
    if (expectedAccountId && auth.$id !== expectedAccountId) {
      // Different app/account on the shared Appwrite endpoint. Never adopt it.
      forgetPwaAccount();
      return { user: null, offline: false };
    }
    try { localStorage.setItem(LAST_ACCOUNT, auth.$id); } catch { /* Optional cache. */ }
    const docs = await databases.listDocuments({
      databaseId: requireSetting(settings.databaseId, 'VITE_APPWRITE_DATABASE_ID'),
      collectionId: requireSetting(settings.usersCollectionId, 'VITE_APPWRITE_USERS_COLLECTION_ID'),
      queries: [Query.equal('accountId', auth.$id), Query.limit(1)],
    });
    const user = docs.documents[0] as unknown as NooklyUser | undefined;
    if (!user) throw new Error('Your Appwrite account exists, but its Nookly user profile was not found.');
    if (!['tenant', 'student', 'landlord'].includes(user.userMode)) {
      // The PWA is accommodation-only; never reveal driver UI.
      forgetPwaAccount();
      return { user: null, offline: false };
    }
    try { await setCachedProfile(auth.$id, user); } catch { /* Offline caching is optional. */ }
    return { user, offline: false };
  } catch (error) {
    if (navigator.onLine) {
      if (isUnauthenticated(error)) {
        if (expectedAccountId) forgetPwaAccount();
        return { user: null, offline: false };
      }
      throw error;
    }
    const id = expectedAccountId || getPwaAccountId();
    return { user: id ? await getCachedProfile<NooklyUser>(id) : null, offline: true };
  }
}

/** Avoid overwriting/revoking a session belonging to Nookly Organizations.
 * Appwrite authenticates the entire browser against the same endpoint/project.
 * Users who need both apps simultaneously should use separate browser profiles.
 */
async function ensureNoOtherSession(): Promise<void> {
  try {
    const existing = await account.get();
    if (existing) {
      throw new Error('Another Nookly session is active in this browser. Open Accommodation in a separate Edge profile or InPrivate window, or sign out of that other app first. We will not replace its session.');
    }
  } catch (error) {
    if (isUnauthenticated(error)) return;
    throw error;
  }
}

export async function signIn(email: string, password: string): Promise<NooklyUser> {
  if (!navigator.onLine) throw new Error('Sign in requires internet access. You can still browse saved accommodation offline.');
  await ensureNoOtherSession();
  await account.createEmailPasswordSession({ email: email.trim().toLowerCase(), password });
  try {
    const result = await loadSession();
    if (!result.user) throw new Error('Your account was authenticated, but its Nookly profile is not available for this accommodation app.');
    rememberPwaAccount(result.user.accountId);
    return result.user;
  } catch (error) {
    // Only revoke the session we JUST created, never an inherited organization session.
    try { await account.deleteSession({ sessionId: 'current' }); } catch { /* Best effort. */ }
    forgetPwaAccount();
    throw error;
  }
}

export async function signOut(): Promise<void> {
  if (!navigator.onLine) throw new Error('Reconnect before signing out so the server session can be closed safely.');
  const expected = getPwaAccountId();
  if (!expected) { forgetPwaAccount(); return; }
  try {
    const current = await account.get();
    if (current.$id !== expected) { forgetPwaAccount(); return; }
    await account.deleteSession({ sessionId: 'current' });
    forgetPwaAccount();
  } catch (error) {
    if (isUnauthenticated(error)) { forgetPwaAccount(); return; }
    throw error;
  }
}

export type RegisterInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  userMode: 'tenant' | 'landlord';
  tenantType?: TenantType;
  schoolLocation?: string;
  organizationId?: string;
  /** User-entered institution name; not an Appwrite organization membership or verified school. */
  institutionNotListed?: boolean;
  avatarFile?: File | null;
};
export type RegisterResult = { user: NooklyUser; warnings: string[] };

function validateRegistration(input: RegisterInput): void {
  if (!input.name.trim()) throw new Error('Enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) throw new Error('Enter a valid email address.');
  if (!input.phone.trim()) throw new Error('Enter your phone number.');
  if (!['tenant', 'landlord'].includes(input.userMode)) throw new Error('Choose tenant or landlord.');
  if (input.userMode === 'tenant' && !['student','family','single'].includes(input.tenantType ?? '')) throw new Error('Choose your tenant type.');
  if (input.userMode === 'tenant' && input.tenantType === 'student') {
    if (!input.schoolLocation?.trim()) throw new Error('Enter or select your institution name.');
    if (input.schoolLocation.trim().length < 3 || input.schoolLocation.trim().length > 140)
      throw new Error('Institution name must be between 3 and 140 characters.');
    if (!input.institutionNotListed && !input.organizationId?.trim())
      throw new Error('Select a registered institution or choose Other.');
    if (input.institutionNotListed && input.organizationId?.trim())
      throw new Error('An unregistered institution cannot have a registered organization ID.');
  }
  if (input.password.length < 8) throw new Error('Password must have at least 8 characters.');
  if (input.password !== input.confirmPassword) throw new Error('Passwords do not match.');
  if (input.avatarFile && (!['image/jpeg','image/png','image/webp'].includes(input.avatarFile.type) || input.avatarFile.size > 5 * 1024 * 1024)) {
    throw new Error('Choose a photo (JPG, PNG or WebP) smaller than 5 MB.');
  }
}

/** Mobile-compatible account creation. The first user document is required;
 * supporting tenant/landlord rows are attempted independently as on mobile.
 * No API keys or privileged credentials are used in the browser.
 */
export async function createAccount(input: RegisterInput, mode: 'new' | 'repair' = 'new'): Promise<RegisterResult> {
  if (!navigator.onLine) throw new Error('Connect to the internet to create your Nookly account.');
  validateRegistration(input);
  if (mode === 'new') await ensureNoOtherSession();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const phone = input.phone.trim();
  const tenantType = input.userMode === 'tenant' ? input.tenantType : undefined;
  const schoolLocation = tenantType === 'student' ? input.schoolLocation!.trim().toLowerCase() : undefined;
  let auth: { $id: string; email: string };
  let existingProfile: NooklyUser | undefined;

  if (mode === 'repair') {
    // The Appwrite auth account already exists. NEVER create another one here.
    let current: { $id: string; email: string } | null = null;
    try { current = await account.get(); }
    catch (error) { if (!isUnauthenticated(error)) throw error; }
    if (!current) {
      // Only establish a session if no other application's session is active.
      await ensureNoOtherSession();
      await account.createEmailPasswordSession({ email, password: input.password });
      current = await account.get();
    }
    if (current.email.trim().toLowerCase() !== email) {
      throw new Error('Another account is signed in to this browser. Use the same email as that account or open a separate browser profile. No account data was changed.');
    }
    auth = current;
    // Never create a duplicate profile for an already complete account.
    const existing = await databases.listDocuments({
      databaseId: requireSetting(settings.databaseId, 'VITE_APPWRITE_DATABASE_ID'),
      collectionId: requireSetting(settings.usersCollectionId, 'VITE_APPWRITE_USERS_COLLECTION_ID'),
      queries: [Query.equal('accountId', auth.$id), Query.limit(1)],
    });
    if (existing.documents.length) {
      existingProfile = existing.documents[0] as unknown as NooklyUser;
      if (existingProfile.accountId !== auth.$id ||
          !['tenant','student','landlord'].includes(existingProfile.userMode)) {
        throw new NooklyError('This account cannot be repaired here.');
      }
    }
  } else {
    const created = await account.create({ userId: ID.unique(), email, password: input.password, name });
    auth = { $id: created.$id, email };
    // If session creation fails, auth account may exist. Do not create duplicates.
    try { await account.createEmailPasswordSession({ email, password: input.password }); }
    catch (error) {
      reportError('register','unknown'); throw new NooklyError('Your account has been created. Please sign in to continue; don’t register again.');
    }
  }

  let userDoc: NooklyUser;
  if (existingProfile) {
    userDoc = existingProfile;
  } else try {
    userDoc = await databases.createDocument({
      databaseId: requireSetting(settings.databaseId, 'VITE_APPWRITE_DATABASE_ID'),
      collectionId: requireSetting(settings.usersCollectionId, 'VITE_APPWRITE_USERS_COLLECTION_ID'),
      documentId: ID.unique(),
      data: {
        email, name, accountId: auth.$id, phone, avatar: initialsAvatarUrl(name), userMode: input.userMode,
        ...(tenantType ? { tenantType } : {}),
        ...(schoolLocation ? { schoolLocation } : {}),
      },
    }) as unknown as NooklyUser;
  } catch (error) {
    // Keep the new session (we know this PWA created it), so an administrator
    // can recover the profile. Don't delete a user's account or claim rollback.
    reportError('register','unknown'); throw new NooklyError(mode === 'repair'
      ? 'We couldn’t finish setting up your profile. Please try again without creating another account.'
      : 'Your account has been created, but your profile is incomplete. Choose Finish existing registration to continue.');
  }

  rememberPwaAccount(auth.$id);
  try { await setCachedProfile(auth.$id, userDoc); } catch { /* Optional. */ }
  const warnings: string[] = [];

  const createSupportingDoc = async (
    collectionId: string,
    label: string,
    data: Record<string, unknown>
  ) => {
    if (!collectionId) {
      reportError('register', 'configuration');
      warnings.push(label + ' setup is incomplete.');
      return;
    }

    const userId = String(data.userId);

    const find = async () => {
      const result = await databases.listDocuments({
        databaseId: settings.databaseId,
        collectionId,
        queries: [
          Query.equal('userId', userId),
          Query.limit(2)
        ],
      });

      return result.documents;
    };

    try {
      const existing = await find();

      if (existing.length > 1) {
        warnings.push(label + ' needs support attention.');
        return;
      }

      if (existing.length === 1) return;

      try {
        await databases.createDocument({
          databaseId: settings.databaseId,
          collectionId,
          documentId: userId,
          data,
        });
      } catch (error) {
        // Recover if a write succeeded but its response was lost.
        const recovered = await find();
        if (recovered.length !== 1) throw error;
      }
    } catch (error) {
      reportError('register', 'unknown');
      const code = Number(
        (error as {code?: unknown})?.code
      );

      console.warn('[NOOKLY REGISTRATION]', {
        stage: label,
        status: Number.isInteger(code) ? code : 0
      });

      warnings.push(
        label + ' could not be completed. Try finishing registration again.'
      );
    }
  };

  if (userDoc.userMode === 'tenant' ||
      userDoc.userMode === 'student') {

    await createSupportingDoc(
      settings.tenantProfilesCollectionId,
      'Tenant profile',
      {
        userId: auth.$id,
        tenantScore: 0,
        isIdVerified: false,
        landlordReviews: JSON.stringify([]),
        onTimePayments: 0,
        totalPayments: 0,
        paymentReliability: 0,
        previousLandlords: JSON.stringify([]),
        totalRentalMonths: 0,
      }
    );

    // Organization tenancy records belong to the lease workflow.

  } else if (userDoc.userMode === 'landlord') {

    await createSupportingDoc(
      settings.landlordsCollectionId,
      'Landlord profile',
      {
        userId: userDoc.$id,
        email: auth.email,
        properties: 0,
      }
    );

    // The real phone number remains in users.phone.
    // The legacy landlord phone attribute expects a URL.
  }


  if (input.avatarFile) {
    let stage = 'prepare';

    try {
      const bucketId = requireSetting(
        settings.bucketId,
        'VITE_APPWRITE_BUCKET_ID'
      );

      const photo = await prepareAvatar(input.avatarFile);

      stage = 'upload';

      const uploaded = await storage.createFile({
        bucketId,
        fileId: ID.unique(),
        file: photo,
      });

      stage = 'profile-update';

      const avatar = String(storage.getFileView({
        bucketId,
        fileId: uploaded.$id,
      }));

      const saved = await databases.updateDocument({
        databaseId: settings.databaseId,
        collectionId: settings.usersCollectionId,
        documentId: userDoc.$id,
        data: { avatar },
      });

      userDoc = saved as unknown as NooklyUser;

    } catch (error) {
      reportError('register', 'unknown');

      const code = Number(
        (error as {code?: unknown})?.code
      );

      console.warn('[NOOKLY AVATAR]', {
        stage,
        status: Number.isInteger(code) ? code : 0
      });

      warnings.push(
        stage === 'prepare'
          ? 'We could not prepare your photo. Try another JPG or PNG.'
          : stage === 'upload'
          ? 'Your profile photo could not be uploaded. You can try again.'
          : 'Your photo was uploaded, but we could not update your profile.'
      );
    }
  }

  try { await setCachedProfile(auth.$id, userDoc); } catch { /* Optional cache. */ }
  return { user: userDoc, warnings: [...new Set(warnings)] };
}

/** Recover a partially created account without making a second auth account. */
export async function repairAccount(input: RegisterInput): Promise<RegisterResult> {
  return createAccount(input, 'repair');
}
