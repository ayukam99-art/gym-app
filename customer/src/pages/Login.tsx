import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dumbbell, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [gender, setGender] = useState<'' | 'male' | 'female' | 'other'>('');
  const [gymCode, setGymCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        toast.success('Welcome back!');
        navigate('/');
        return;
      }

      // Sign Up validations
      const trimmedCode = gymCode.trim().toUpperCase();
      if (!trimmedCode) {
        throw new Error('Gym Code is required to sign up. Ask your gym owner for the code.');
      }
      if (!fullName.trim()) {
        throw new Error('Full name is required.');
      }
      if (!phone.trim()) {
        throw new Error('Phone number is required.');
      }
      const ageValue = age.trim() ? Number(age) : null;
      const weightValue = weightKg.trim() ? Number(weightKg) : null;
      const heightValue = heightCm.trim() ? Number(heightCm) : null;
      if (ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 1 || ageValue > 120)) {
        throw new Error('Age must be a whole number between 1 and 120.');
      }
      if (weightValue !== null && (!Number.isFinite(weightValue) || weightValue <= 0 || weightValue > 1000)) {
        throw new Error('Weight must be greater than 0 and no more than 1000 kg.');
      }
      if (heightValue !== null && (!Number.isFinite(heightValue) || heightValue <= 0 || heightValue > 300)) {
        throw new Error('Height must be greater than 0 and no more than 300 cm.');
      }
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      if (password !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }

      const { data: reusableAt, error: reuseError } = await supabase.rpc(
        'check_customer_email_reuse',
        { input_email: email.trim() }
      );
      if (reuseError) throw new Error(formatSupabaseError(reuseError));
      if (reusableAt) {
        const availableDate = new Date(reusableAt).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        });
        throw new Error(
          `This email was used for an account that was permanently deleted. You can reuse this email after 10 days, from ${availableDate}.`
        );
      }

      // 1. Verify Gym Code against Supabase BEFORE creating the Auth account
      const { data: codeValid, error: verifyErr } = await supabase.rpc('verify_gym_code', {
        input_code: trimmedCode,
      });
      if (verifyErr) throw new Error(formatSupabaseError(verifyErr));
      if (!codeValid) {
        throw new Error('Invalid Gym Code. Please get the correct code from your gym owner.');
      }

      // 2. Create Supabase Auth user with profile metadata
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            gym_code: trimmedCode,
            age: ageValue,
            weight_kg: weightValue,
            height_cm: heightValue,
            gender: gender || null,
          },
        },
      });
      if (signUpErr) throw signUpErr;

      // 3. If session is active immediately, create the member record right away
      if (signUpData.session) {
        const { error: regErr } = await supabase.rpc('register_customer_member', {
          input_code: trimmedCode,
          input_full_name: fullName.trim(),
          input_phone: phone.trim(),
          input_email: email.trim(),
          input_age: ageValue,
          input_weight_kg: weightValue,
          input_height_cm: heightValue,
          input_gender: gender || null,
        });
        if (regErr) throw new Error(formatSupabaseError(regErr));
        toast.success('Account created! You are now registered with your gym.');
        navigate('/');
      } else {
        const msg =
          'Account created! Please confirm your email, then sign in. Your gym profile will be added automatically.';
        setNotice(msg);
        toast.success(msg);
        setMode('signin');
        setPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to authenticate';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center overflow-y-auto bg-zinc-950 p-4 py-8">
      <div className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500 flex items-center justify-center mb-3">
            <Dumbbell className="h-7 w-7 text-zinc-950" />
          </div>
          <h1 className="text-xl font-bold">My Gym App</h1>
          <p className="text-xs text-zinc-400 mt-1">
            {mode === 'signin'
              ? 'Sign in to view your workout & diet'
              : 'Enter your Gym Code from the owner to join'}
          </p>
        </div>

        {/* Sign In / Sign Up Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800 mb-5">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`py-2 rounded-lg text-xs font-medium transition-colors ${
              mode === 'signin' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2 rounded-lg text-xs font-medium transition-colors ${
              mode === 'signup' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium mb-1">
                  <KeyRound className="h-3.5 w-3.5" />
                  Gym Code *
                </label>
                <input
                  required
                  value={gymCode}
                  onChange={(e) => setGymCode(e.target.value.toUpperCase())}
                  className="w-full rounded-xl bg-zinc-950 border border-emerald-500/40 px-3 py-2.5 text-sm font-mono tracking-wider uppercase focus:border-emerald-500 outline-none"
                  placeholder="GYM1234"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Full Name *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                  placeholder="Rahul Sharma"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Phone Number *</label>
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                  placeholder="9876543210"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Age (years)</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    step={1}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                    placeholder="Age"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as typeof gender)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                  >
                    <option value="">Select</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    min={0.1}
                    max={1000}
                    step={0.1}
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                    placeholder="Weight"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    min={0.1}
                    max={300}
                    step={0.1}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                    placeholder="Height"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Email *</label>
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
              placeholder="member@example.com"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Password *</label>
            <input
              type="password"
              required
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
              placeholder="••••••••"
            />
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Confirm Password *</label>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm focus:border-emerald-500 outline-none"
                placeholder="••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 font-semibold text-sm text-zinc-950 transition-colors disabled:opacity-50"
          >
            {loading
              ? mode === 'signin'
                ? 'Signing in...'
                : 'Verifying & Joining...'
              : mode === 'signin'
              ? 'Sign In'
              : 'Verify Code & Sign Up'}
          </button>
        </form>
      </div>
    </div>
  );
}
