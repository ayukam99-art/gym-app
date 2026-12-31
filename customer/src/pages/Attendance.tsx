import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Camera, QrCode } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { toast } from 'sonner';
import { fetchCurrentMember } from '../lib/member';
import { formatSupabaseError, supabase } from '../lib/supabase';

interface AttendanceCheckIn {
  checked_in_at: string;
  attendance_date: string;
}

function todayInGymTimezone() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function Attendance() {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState<AttendanceCheckIn | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerStarting, setScannerStarting] = useState(false);
  const processingRef = useRef(false);
  const lastRejectedCodeRef = useRef<string | null>(null);
  const today = todayInGymTimezone();

  useEffect(() => {
    let active = true;

    const loadTodayCheckIn = async () => {
      try {
        const member = await fetchCurrentMember();
        if (!active) return;
        if (!member) return;
        setMemberId(member.id);

        const { data, error } = await supabase
          .from('attendance')
          .select('attendance_date, checked_in_at')
          .eq('member_id', member.id)
          .eq('attendance_date', today)
          .maybeSingle();

        if (error) {
          toast.error(formatSupabaseError(error));
          return;
        }
        if (active && data) setCheckIn(data as AttendanceCheckIn);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load today’s attendance');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadTodayCheckIn();
    return () => {
      active = false;
    };
  }, [today]);

  useEffect(() => {
    if (!scannerOpen || loading || !memberId || checkIn) return;

    const scanner = new Html5Qrcode('attendance-qr-reader');
    let scannerActive = true;
    let scannerStarted = false;

    const startPromise = scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          if (processingRef.current) return;
          const token = decodedText.trim();
          if (!UUID_PATTERN.test(token)) {
            if (lastRejectedCodeRef.current !== token) {
              lastRejectedCodeRef.current = token;
              toast.error('That QR code is not a gym attendance scanner.');
            }
            return;
          }

          lastRejectedCodeRef.current = null;
          processingRef.current = true;
          setProcessing(true);
          scanner.pause(true);

          void (async () => {
            try {
              const { data, error } = await supabase.rpc('mark_attendance', { input_token: token });
              if (error) throw new Error(formatSupabaseError(error));
              const result = Array.isArray(data) ? data[0] : data;
              if (!result?.checked_in_at) throw new Error('The attendance response was incomplete.');

              setCheckIn({ checked_in_at: result.checked_in_at, attendance_date: today });
              if (scannerActive) {
                toast.success(
                  result.status === 'already_marked'
                    ? 'Your attendance was already marked for today.'
                    : 'Attendance marked successfully!'
                );
              }
            } catch (error) {
              processingRef.current = false;
              setProcessing(false);
              if (!scannerActive) return;
              toast.error(error instanceof Error ? error.message : 'Unable to mark attendance');
              scanner.resume();
            }
          })();
        },
        () => undefined
      )
      .then(() => {
        scannerStarted = true;
        if (scannerActive) setScannerStarting(false);
      })
      .catch((error: unknown) => {
        if (!scannerActive) return;
        toast.error(error instanceof Error ? error.message : 'Unable to start the camera');
        setScannerStarting(false);
        setScannerOpen(false);
      });

    return () => {
      scannerActive = false;
      void startPromise
        .then(async () => {
          if (scannerStarted) await scanner.stop();
          scanner.clear();
        })
        .catch((error: unknown) => {
          console.error('Failed to stop attendance QR scanner:', error);
        });
    };
  }, [checkIn, loading, memberId, scannerOpen, today]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <CalendarCheck className="h-6 w-6 text-emerald-400" />
          Gym Attendance
        </h1>
        <p className="mt-1 text-sm text-zinc-400">Scan your gym’s attendance QR code to check in.</p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          Checking today’s attendance...
        </div>
      ) : !memberId ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          No member profile is linked to this account. Please contact your gym.
        </div>
      ) : checkIn ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <CalendarCheck className="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <h2 className="text-lg font-semibold">You’re checked in</h2>
          <p className="mt-1 text-sm text-zinc-300">
            {new Date(checkIn.checked_in_at).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
              timeZone: 'Asia/Kolkata',
            })}
          </p>
          <p className="mt-2 text-xs text-zinc-400">Attendance can be marked once per day.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-400" />
            <h2 className="text-sm font-semibold">Scan attendance QR</h2>
          </div>
          {scannerOpen ? (
            <>
              <div
                id="attendance-qr-reader"
                className="mx-auto w-full max-w-xl overflow-hidden rounded-xl bg-zinc-950 text-zinc-100"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="mt-4 w-full rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
              >
                Stop scanning
              </button>
              <p className="mt-4 text-center text-xs text-zinc-500">
                {processing
                  ? 'Marking your attendance...'
                  : scannerStarting
                  ? 'Starting camera...'
                  : 'Point your camera at the QR displayed by your gym.'}
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setScannerStarting(true);
                setScannerOpen(true);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Camera className="h-4 w-4" />
              Scan QR to Check In
            </button>
          )}
        </div>
      )}
    </div>
  );
}
