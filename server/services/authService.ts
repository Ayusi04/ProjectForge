import { getSupabaseAdminClient } from './supabaseService.ts';

export async function listSupabaseUsers() {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 50 });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 502 });
  }

  return (data.users ?? []).map((u) => ({
    id: u.id,
    email: u.email ?? 'unknown',
    provider: (u.app_metadata?.provider as string) || 'email',
    createdAt: u.created_at ? u.created_at.slice(0, 10) : '',
    lastSignIn: u.last_sign_in_at ? u.last_sign_in_at.replace('T', ' ').slice(0, 19) + ' UTC' : 'Never',
    status: u.email_confirmed_at ? ('Verified' as const) : ('Pending' as const),
  }));
}

export async function createSupabaseUser(params: {
  email: string;
  password: string;
  emailConfirm?: boolean;
}) {
  const email = params.email.trim();
  if (!email || !email.includes('@')) {
    throw Object.assign(new Error('Valid email address is required.'), { status: 400 });
  }
  if (!params.password || params.password.length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters long.'), { status: 400 });
  }

  const client = getSupabaseAdminClient();
  const { data, error } = await client.auth.admin.createUser({
    email,
    password: params.password,
    email_confirm: params.emailConfirm ?? true,
  });

  if (error || !data.user) {
    throw Object.assign(new Error(error?.message || 'Failed to create user.'), { status: 400 });
  }

  return {
    id: data.user.id,
    email: data.user.email ?? email,
    provider: 'email',
    createdAt: data.user.created_at ? data.user.created_at.slice(0, 10) : '',
    lastSignIn: 'Never',
    status: data.user.email_confirmed_at ? ('Verified' as const) : ('Pending' as const),
  };
}

export async function updateSupabaseUserPassword(userId: string, newPassword: string) {
  if (!userId.trim()) {
    throw Object.assign(new Error('User ID is required.'), { status: 400 });
  }
  if (!newPassword || newPassword.length < 8) {
    throw Object.assign(new Error('New password must be at least 8 characters.'), { status: 400 });
  }

  const client = getSupabaseAdminClient();
  const { error } = await client.auth.admin.updateUserById(userId.trim(), {
    password: newPassword,
  });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { updated: true };
}

export async function deleteSupabaseUser(userId: string, approved: boolean) {
  if (!approved) {
    throw Object.assign(new Error('Approval required before deleting an authentication user.'), {
      code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      status: 409,
    });
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.auth.admin.deleteUser(userId.trim());
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { deleted: true };
}
