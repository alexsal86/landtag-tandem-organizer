import { useState, useEffect } from 'react';
import { debugConsole } from '@/utils/debugConsole';
import { Loader2, Save, TestTube, CheckCircle, XCircle, Link2, ShieldCheck, LogIn, ChevronDown, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { supabase } from '@/integrations/supabase/client';
import { useMatrixClient } from '@/contexts/MatrixClientContext';
import { notify } from "@/lib/notify";
import { rememberMatrixOwner, rememberMatrixRecoveryKeyConfirmed } from "@/features/privacy/localData";
import { matrixCredentialNeedsReauth } from "@/features/privacy/matrixCredentialTrust";

export function MatrixLoginForm() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const {
    isConnected,
    connect,
    disconnect,
    credentials,
    requestSelfVerification,
    activeSasVerification,
    confirmSasVerification,
    rejectSasVerification,
    lastVerificationError,
    resetCryptoStore,
  } = useMatrixClient();

  const [matrixUserId, setMatrixUserId] = useState('');
  const [password, setPassword] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [needsReauth, setNeedsReauth] = useState(false);
  const [homeserverUrl, setHomeserverUrl] = useState('https://matrix.org');
  const [deviceId, setDeviceId] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [testResult, setTestResult] = useState<'success' | 'error' | null>(null);
  const [verificationTargetDeviceId, setVerificationTargetDeviceId] = useState('');
  const [isStartingVerification, setIsStartingVerification] = useState(false);
  const [isConfirmingSas, setIsConfirmingSas] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Load existing credentials
  useEffect(() => {
    const loadCredentials = async () => {
      if (!user || !currentTenant?.id) return;

      try {
        const [{ data: profile }, { data: credential }] = await Promise.all([
          supabase
            .from('profiles')
            .select('matrix_user_id, matrix_homeserver_url')
            .eq('user_id', user.id)
            .eq('tenant_id', currentTenant.id)
            .maybeSingle(),
          supabase
            .from('matrix_credentials')
            .select('access_token, homeserver_url, legacy_exposed')
            .eq('user_id', user.id)
            .eq('tenant_id', currentTenant.id)
            .maybeSingle(),
        ]);

        if (profile || credential) {
          const loadedUserId = profile?.matrix_user_id || '';
          // Belasteter Altbestand wird gemeldet, aber nicht vorbefüllt: Der
          // Token gilt als möglicherweise offengelegt und muss neu entstehen.
          const legacy = matrixCredentialNeedsReauth(credential);
          setNeedsReauth(legacy);
          setMatrixUserId(loadedUserId);
          setAccessToken(legacy ? '' : credential?.access_token || '');
          setHomeserverUrl(credential?.homeserver_url || profile?.matrix_homeserver_url || 'https://matrix.org');
          if (loadedUserId) {
            setDeviceId(localStorage.getItem(`matrix_device_id:${loadedUserId}`) || '');
            setRecoveryKey(localStorage.getItem(`matrix_recovery_key:${loadedUserId}`) || '');
          }
        }
      } catch (error) {
        debugConsole.error('Error loading Matrix credentials:', error);
      }
    };

    loadCredentials();
  }, [user, currentTenant?.id]);

  const deriveHomeserverUrl = (userId: string): string => {
    // Extract server from @user:server.tld -> https://server.tld
    const parts = userId.split(':');
    if (parts.length >= 2) {
      const server = parts.slice(1).join(':');
      return `https://${server}`;
    }
    return homeserverUrl;
  };

  const handlePasswordLogin = async () => {
    const trimmedUserId = matrixUserId.trim();
    if (!trimmedUserId || !trimmedUserId.startsWith('@') || !trimmedUserId.includes(':')) {
      notify.error('Ungültige Matrix User ID', {
        description: 'Format: @benutzername:server.tld'
});
      return;
    }

    const loginPassword = password.trim();
    if (!loginPassword) {
      notify.error('Fehler', {
        description: 'Bitte geben Sie Ihr Passwort ein'
});
      return;
    }

    if (!user || !currentTenant?.id) return;

    setIsLoggingIn(true);
    setPassword('');

    try {
      const effectiveHomeserver = homeserverUrl.trim() || deriveHomeserverUrl(trimmedUserId);
      const localpart = trimmedUserId.split(':')[0].substring(1);

      const response = await fetch(`${effectiveHomeserver}/_matrix/client/v3/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'm.login.password',
          identifier: {
            type: 'm.id.user',
            user: localpart,
          },
          password: loginPassword,
          initial_device_display_name: 'LandtagsOS',
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.errcode || `HTTP ${response.status}`);
      }

      // Update form fields with received credentials
      const newAccessToken = data.access_token;
      const newDeviceId = data.device_id || '';
      const confirmedUserId = data.user_id || trimmedUserId;

      setAccessToken(newAccessToken);
      setDeviceId(newDeviceId);
      setMatrixUserId(confirmedUserId);
      setHomeserverUrl(effectiveHomeserver);

      // Matrix-ID und Homeserver ans Profil, den Token in die eigene,
      // nur für dieses Konto lesbare Tabelle.
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          matrix_user_id: confirmedUserId,
          matrix_homeserver_url: effectiveHomeserver,
        })
        .eq('user_id', user.id)
        .eq('tenant_id', currentTenant.id);
      if (profileError) throw profileError;

      const { error: credentialError } = await supabase
        .from('matrix_credentials')
        .upsert({
          user_id: user.id,
          tenant_id: currentTenant.id,
          matrix_user_id: confirmedUserId,
          access_token: newAccessToken,
          homeserver_url: effectiveHomeserver,
          legacy_exposed: false,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,tenant_id' });
      if (credentialError) throw new Error(`Matrix-Zugangsdaten konnten nicht gespeichert werden: ${credentialError.message}`);

      // Persist device ID locally
      if (newDeviceId) {
        localStorage.setItem(`matrix_device_id:${confirmedUserId}`, newDeviceId);
      }
      // Matrix-Geheimnisse tragen die Matrix-ID; die Zuordnung zum Konto lässt
      // die Abmeldung warnen und gezielt löschen.
      rememberMatrixOwner(confirmedUserId, user.id);

      // Connect: UIA-Passwort wird nicht persistent gespeichert, aber temporär im Speicher/Request verwendet.
      await connect(
        {
          userId: confirmedUserId,
          accessToken: newAccessToken,
          homeserverUrl: effectiveHomeserver,
          deviceId: newDeviceId || undefined,
        },
        { uiaPassword: loginPassword },
      );

      notify.success('Angemeldet', {
        description: `Verbunden als ${confirmedUserId}`
});
    } catch (error) {
      debugConsole.error('Matrix password login failed:', error instanceof Error ? error.message : 'Unbekannter Fehler');
      notify.actionError('Matrix-Anmeldung', {
        error,
        impact: 'Die Anmeldung wurde nicht abgeschlossen; die Zugangsdaten bleiben im Formular.',
        nextStep: 'Prüfen Sie User ID, Passwort und Homeserver und versuchen Sie es erneut.',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const validateInputs = () => {
    if (!matrixUserId.trim()) {
      notify.error('Fehler', { description: 'Bitte geben Sie Ihre Matrix User ID ein'
});
      return false;
    }
    if (!matrixUserId.startsWith('@') || !matrixUserId.includes(':')) {
      notify.error('Ungültige Matrix User ID', { description: 'Format: @benutzername:server.tld'
});
      return false;
    }
    if (!accessToken.trim()) {
      notify.error('Fehler', { description: 'Bitte geben Sie Ihren Access Token ein'
});
      return false;
    }
    if (!homeserverUrl.trim() || !homeserverUrl.startsWith('http')) {
      notify.error('Ungültige Homeserver URL', { description: 'Format: https://matrix.example.org'
});
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!validateInputs() || !user || !currentTenant?.id) return;

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          matrix_user_id: matrixUserId.trim(),
          matrix_homeserver_url: homeserverUrl.trim()
        })
        .eq('user_id', user.id)
        .eq('tenant_id', currentTenant.id);

      if (error) throw error;

      const { error: credentialError } = await supabase
        .from('matrix_credentials')
        .upsert({
          user_id: user.id,
          tenant_id: currentTenant.id,
          matrix_user_id: matrixUserId.trim(),
          access_token: accessToken.trim(),
          homeserver_url: homeserverUrl.trim(),
          legacy_exposed: false,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,tenant_id' });
      if (credentialError) throw credentialError;

      const sanitizedUserId = matrixUserId.trim();
      rememberMatrixOwner(sanitizedUserId, user.id);
      const trimmedDeviceId = deviceId.trim();
      const trimmedRecoveryKey = recoveryKey.trim();
      if (trimmedDeviceId) {
        localStorage.setItem(`matrix_device_id:${sanitizedUserId}`, trimmedDeviceId);
      } else {
        localStorage.removeItem(`matrix_device_id:${sanitizedUserId}`);
      }
      if (trimmedRecoveryKey) {
        localStorage.setItem(`matrix_recovery_key:${sanitizedUserId}`, trimmedRecoveryKey);
        // Wer den Schlüssel hier einträgt, hat ihn zur Hand – das gilt als
        // bestätigte zweite Kopie und beendet die Warnung beim Abmelden.
        rememberMatrixRecoveryKeyConfirmed(sanitizedUserId);
      } else {
        localStorage.removeItem(`matrix_recovery_key:${sanitizedUserId}`);
      }

      notify.success('Gespeichert', { description: 'Matrix-Zugangsdaten wurden gespeichert' 
});

      await connect({
        userId: matrixUserId.trim(),
        accessToken: accessToken.trim(),
        homeserverUrl: homeserverUrl.trim(),
        deviceId: deviceId.trim() || undefined,
      });
    } catch (error) {
      debugConsole.error('Error saving Matrix credentials:', error);
      notify.actionError('Matrix-Zugangsdaten speichern', {
        error,
        impact: 'Die Zugangsdaten wurden nicht gespeichert.',
        nextStep: 'Prüfen Sie die Verbindung und versuchen Sie es erneut.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (!validateInputs()) return;

    setIsTesting(true);
    setTestResult(null);

    try {
      await connect({
        userId: matrixUserId.trim(),
        accessToken: accessToken.trim(),
        homeserverUrl: homeserverUrl.trim(),
        deviceId: deviceId.trim() || undefined,
      });
      await new Promise(resolve => setTimeout(resolve, 2000));
      setTestResult('success');
      notify.success('Test erfolgreich', { description: 'Verbindung zu Matrix wurde hergestellt' 
});
    } catch (error) {
      debugConsole.error('Matrix connection test failed:', error);
      setTestResult('error');
      notify.actionError('Matrix-Verbindung testen', {
        error,
        impact: 'Die Verbindung konnte nicht bestätigt werden.',
        nextStep: 'Prüfen Sie Homeserver und Zugangsdaten und testen Sie erneut.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleStartVerification = async () => {
    if (!isConnected) {
      notify.error('Nicht verbunden', { description: 'Bitte zuerst mit Matrix verbinden.'
});
      return;
    }
    setIsStartingVerification(true);
    try {
      await requestSelfVerification(verificationTargetDeviceId.trim() || undefined);
      notify.success('Verifizierung gestartet', {
        description: 'Öffnen Sie Ihren zweiten Element-Login und bestätigen Sie die Geräte-Verifizierung.'
});
    } catch (error) {
      notify.actionError('Geräte-Verifizierung starten', {
        error,
        impact: 'Die Verifizierung wurde nicht gestartet; das Gerät bleibt unverifiziert.',
        nextStep: 'Trennen Sie die Verbindung und starten Sie die Verifizierung erneut.',
      });
    } finally {
      setIsStartingVerification(false);
    }
  };

  const handleDisconnect = () => {
    disconnect();
    notify.success('Getrennt', { description: 'Matrix-Verbindung wurde getrennt' 
});
  };

  const handleConfirmSas = async () => {
    setIsConfirmingSas(true);
    try {
      await confirmSasVerification();
      notify.success('Verifizierung bestätigt', { description: 'Emoji-Code bestätigt. Die Geräte werden als vertrauenswürdig markiert.' 
});
    } catch (error) {
      notify.actionError('Geräte-Verifizierung bestätigen', {
        error,
        impact: 'Das Gerät bleibt unverifiziert.',
        nextStep: 'Starten Sie die Verifizierung erneut und vergleichen Sie die Emoji-Codes.',
      });
    } finally {
      setIsConfirmingSas(false);
    }
  };

  const handleRejectSas = () => {
    rejectSasVerification();
    notify.error('Verifizierung abgebrochen', { description: 'Die Emoji-Codes haben nicht übereingestimmt.'
});
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Link2 className="h-5 w-5" />
          Matrix Chat-Verbindung
        </CardTitle>
        <CardDescription>
          Verbinden Sie Ihren Matrix-Account für den integrierten Chat
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isConnected && (
          <Alert className="bg-palette-green/10 border-palette-green/30">
            <CheckCircle className="h-4 w-4 text-palette-green" />
            <AlertDescription className="text-palette-green">
              Verbunden als {credentials?.userId}
            </AlertDescription>
          </Alert>
        )}

        {needsReauth && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Der gespeicherte Matrix-Zugang stammt aus der Zeit, in der das Token für das ganze Büro sichtbar war. Er wird nicht mehr verwendet – bitte melden Sie sich mit Ihrem Matrix-Passwort neu an.
            </AlertDescription>
          </Alert>
        )}

        {/* Primary: Password Login */}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="matrix-user-id">Matrix User ID</Label>
            <Input
              id="matrix-user-id"
              placeholder="@benutzername:server.tld"
              value={matrixUserId}
              onChange={(e) => setMatrixUserId(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Ihre vollständige Matrix-Benutzer-ID
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="matrix-password">Passwort</Label>
            <Input
              id="matrix-password"
              type="password"
              placeholder="Ihr Matrix-Passwort"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isLoggingIn) handlePasswordLogin();
              }}
            />
            <p className="text-xs text-muted-foreground">
              Wird nur für die Anmeldung verwendet und nicht gespeichert
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="matrix-homeserver">Homeserver URL</Label>
            <Input
              id="matrix-homeserver"
              placeholder="https://matrix.org"
              value={homeserverUrl}
              onChange={(e) => setHomeserverUrl(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Wird automatisch aus der User ID abgeleitet, kann aber manuell überschrieben werden
            </p>
          </div>

          <Button onClick={handlePasswordLogin} disabled={isLoggingIn || !matrixUserId.trim() || !password.trim()} className="w-full">
            {isLoggingIn ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4 mr-2" />
            )}
            Mit Passwort anmelden
          </Button>
        </div>

        {/* Advanced: Manual Access Token */}
        <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="w-full justify-between text-muted-foreground">
              Erweitert: Manueller Access Token
              <ChevronDown className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="matrix-access-token">Access Token</Label>
              <Input
                id="matrix-access-token"
                type="password"
                placeholder="syt_xxxxx..."
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="matrix-device-id">Device ID (wichtig für E2EE)</Label>
              <Input
                id="matrix-device-id"
                placeholder="z.B. ABCDEFGHIJ"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="matrix-recovery-key">Recovery Key (optional)</Label>
              <Input
                id="matrix-recovery-key"
                type="password"
                placeholder="Für Secret Storage & Key Backup"
                value={recoveryKey}
                onChange={(e) => setRecoveryKey(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                Speichern
              </Button>
              <Button onClick={handleTest} variant="outline" disabled={isTesting}>
                {isTesting ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : testResult === 'success' ? (
                  <CheckCircle className="h-4 w-4 mr-2 text-palette-green" />
                ) : testResult === 'error' ? (
                  <XCircle className="h-4 w-4 mr-2 text-palette-red" />
                ) : (
                  <TestTube className="h-4 w-4 mr-2" />
                )}
                Verbindung testen
              </Button>
            </div>

            <div className="p-4 bg-muted/50 rounded-lg">
              <h4 className="font-medium mb-2 text-sm">So finden Sie Ihren Access Token:</h4>
              <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                <li>Öffnen Sie Element (oder einen anderen Matrix-Client)</li>
                <li>Gehen Sie zu Einstellungen → Alle Einstellungen</li>
                <li>Klicken Sie auf "Hilfe & Info"</li>
                <li>Scrollen Sie zu "Erweitert"</li>
                <li>Klicken Sie auf "Access Token" (mit Vorsicht behandeln!)</li>
              </ol>
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Connection status actions */}
        {isConnected && (
          <Button onClick={handleDisconnect} variant="destructive" size="sm">
            Trennen
          </Button>
        )}

        {lastVerificationError && (
          <Alert variant="destructive">
            <AlertDescription>
              Letzter Verifizierungsfehler: {lastVerificationError}
            </AlertDescription>
          </Alert>
        )}

        {activeSasVerification && (
          <Alert className="border-palette-blue/40 bg-palette-blue/5">
            <AlertDescription className="space-y-3">
              <p className="text-sm font-medium">Emoji-Verifizierung läuft{activeSasVerification.otherDeviceId ? ` (Gerät ${activeSasVerification.otherDeviceId})` : ''}.</p>
              {activeSasVerification.emojis.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {activeSasVerification.emojis.map((item, index) => (
                    <div key={`${item.symbol}-${index}`} className="rounded border px-2 py-1 text-center">
                      <div className="text-xl">{item.symbol}</div>
                      <div className="text-xs text-muted-foreground">{item.description}</div>
                    </div>
                  ))}
                </div>
              ) : activeSasVerification.decimals ? (
                <p className="font-mono text-sm">{activeSasVerification.decimals.join(' · ')}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Warte auf SAS-Daten vom anderen Gerät…</p>
              )}
              <p className="text-xs text-muted-foreground">Vergleichen Sie die Emojis mit dem zweiten Gerät und bestätigen Sie nur bei exakter Übereinstimmung.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handleConfirmSas} disabled={isConfirmingSas || (activeSasVerification.emojis.length === 0 && !activeSasVerification.decimals)}>
                  {isConfirmingSas ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Emojis stimmen überein
                </Button>
                <Button size="sm" variant="destructive" onClick={handleRejectSas}>Emojis stimmen nicht</Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        {isConnected && (
          <div className="space-y-2 rounded-md border p-3 bg-muted/30">
            <Label htmlFor="verify-device-id">Anderes Gerät verifizieren (optional Device ID)</Label>
            <Input
              id="verify-device-id"
              placeholder="z.B. ABCDEFGHIJ"
              value={verificationTargetDeviceId}
              onChange={(e) => setVerificationTargetDeviceId(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Startet eine Verifizierungsanfrage an Ihren eigenen Matrix-Account (SAS/Emoji-Verifizierung).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleStartVerification} variant="secondary" disabled={isStartingVerification}>
                {isStartingVerification ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4 mr-2" />
                )}
                Geräte-Verifizierung starten
              </Button>
              <Button
                onClick={async () => {
                  setIsStartingVerification(true);
                  try {
                    await resetCryptoStore();
                    notify.success('Crypto zurückgesetzt', {
                      description: 'Der Verschlüsselungs-Speicher wurde gelöscht und die Verbindung neu aufgebaut. Bitte starten Sie die Geräte-Verifizierung erneut.'
});
                  } catch (error) {
                    notify.actionError('Verschlüsselungsspeicher zurücksetzen', {
                      error,
                      impact: 'Der Speicher wurde nicht zurückgesetzt; die bestehende Verbindung bleibt.',
                      nextStep: 'Trennen Sie die Verbindung und versuchen Sie es erneut.',
                    });
                  } finally {
                    setIsStartingVerification(false);
                  }
                }}
                variant="outline"
                size="sm"
                disabled={isStartingVerification}
                className="text-palette-amber border-palette-amber/40 hover:bg-palette-amber/10"
              >
                Verschlüsselungs-Speicher zurücksetzen
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
