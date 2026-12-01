import { useState, useMemo, useRef, useEffect } from 'react';
import type { ChangeEvent, MouseEvent, JSX } from 'react';
import { formatDistanceToNow, format } from 'date-fns';
import { de } from 'date-fns/locale';
import { useNavigate } from 'react-router-dom';
import { buildDeepLinkPath } from '@/utils/notificationDeepLinks';
import { buildAdminHref } from '@/lib/appTargets';
import {
  Bell, CheckCheck, Calendar, MessageSquare, FileText, Users,
  BookOpen, Clock, BarChart3, MapPin, StickyNote, Tag, Settings,
  Search, Filter, X, DollarSign, Volume2, VolumeX, Play,
  Monitor, ArrowUpRight, ArrowDownRight, ArrowUp, Upload, Trash2, Info,
  BellOff, SlidersHorizontal, ShieldCheck
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DecisionQuickResponse } from '@/components/notifications/DecisionQuickResponse';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { useNotifications, type Notification } from '@/contexts/NotificationContext';
import type { NotificationDisplayPreferences } from '@/hooks/useNotificationDisplayPreferences';
import { NotificationSettings } from '@/components/notifications/NotificationSettings';
import { useNotificationDisplayPreferences } from '@/hooks/useNotificationDisplayPreferences';
import { NOTIFICATION_SOUNDS, playNotificationSound, hasCustomSound, saveCustomSound, removeCustomSound, type SoundName } from '@/utils/notificationSounds';
import { cn } from '@/lib/utils';
import { isLetterNotificationType } from '@/utils/letterNotificationTypes';
import { notify } from "@/lib/notify";
import { registerInboxSurface } from "@/features/notifications/toastDelivery";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_META,
} from "@/features/notifications/notificationCategories";
import {
  TOAST_PRIORITIES,
  TOAST_PRIORITY_LABELS,
  isCategoryToastEnabled,
  isPriorityToastEnabled,
  type ToastPriority,
} from "@/features/notifications/toastPreferences";


type NotificationPosition = NotificationDisplayPreferences['position'];
type NotificationSize = NotificationDisplayPreferences['size'];
type NotificationsPageTab = 'all' | 'settings';
type NotificationFilterStatus = 'all' | 'unread' | 'read';

const isNotificationPosition = (value: string): value is NotificationPosition =>
  value === 'top-right' || value === 'top-center' || value === 'bottom-right';

const isNotificationSize = (value: string): value is NotificationSize =>
  value === 'normal' || value === 'large';

const isNotificationsPageTab = (value: string): value is NotificationsPageTab =>
  value === 'all' || value === 'settings';

const isNotificationFilterStatus = (value: string): value is NotificationFilterStatus =>
  value === 'all' || value === 'unread' || value === 'read';

const getNotificationIcon = (type: string) => {
  if (isLetterNotificationType(type)) return FileText;

  switch (type) {
    case 'task_created': case 'task_due': case 'task_assigned': case 'task_updated': return CheckCheck;
    case 'appointment_reminder': return Calendar;
    case 'message_received': return MessageSquare;
    case 'budget_exceeded': return DollarSign;
    case 'system_update': case 'team_announcement_created': return Settings;
    case 'employee_meeting_overdue': case 'employee_meeting_due_soon': case 'employee_meeting_due':
    case 'employee_meeting_reminder': case 'employee_meeting_request_overdue':
    case 'employee_meeting_requested': case 'employee_meeting_request_declined':
    case 'employee_meeting_action_item_overdue': case 'employee_meeting_scheduled': return Users;
    case 'task_decision_request': case 'task_decision_completed': case 'task_decision_complete':
    case 'task_decision_comment_received': case 'task_decision_creator_response':
    case 'task_decision_comment_reaction_received': return MessageSquare;
    case 'document_created': case 'document_mention': case 'news_shared_internal': return FileText;
    case 'knowledge_document_created': return BookOpen;
    case 'meeting_created': return Calendar;
    case 'note_follow_up': return StickyNote;
    case 'topic_mention': return Tag;
    case 'poll_auto_cancelled': case 'poll_auto_completed': case 'poll_restored': return BarChart3;
    case 'vacation_request_pending': case 'sick_leave_request_pending':
    case 'leave_request_approved': case 'leave_request_rejected':
    case 'leave_request_cancelled': case 'leave_request_cancellation_requested': return Clock;
    case 'planning_collaborator_added': return MapPin;
    default: return Bell;
  }
};

// Visual position preview box
function PositionPreviewBox({ position, size }: { position: NotificationPosition; size: NotificationSize }): JSX.Element {
  const isLarge = size === 'large';

  const getToastPosition = (): string => {
    switch (position) {
      case 'top-right': return 'top-1 right-1';
      case 'top-center': return 'top-1 left-1/2 -translate-x-1/2';
      case 'bottom-right': return 'bottom-1 right-1';
      default: return 'bottom-1 right-1';
    }
  };

  return (
    <div className="relative w-40 h-24 border-2 border-border rounded-lg bg-muted/30 mx-auto">
      {/* Mini screen label */}
      <div className="absolute top-0 left-0 right-0 h-2 bg-muted rounded-t-md" />
      {/* Toast indicator */}
      <div
        className={cn(
          "absolute rounded-sm bg-primary/80 transition-all duration-300",
          getToastPosition(),
          isLarge ? "w-12 h-4" : "w-8 h-3"
        )}
      />
    </div>
  );
}

// Display settings component
function NotificationDisplaySettings(): JSX.Element {
  const { preferences, setPreferences } = useNotificationDisplayPreferences();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customSoundLoaded, setCustomSoundLoaded] = useState(hasCustomSound());

  const handlePreview = (): void => {
    // Dismiss existing toasts first so new position/size is visible
    notify.dismiss();
    setTimeout(() => {
      notify.message('Beispiel-Benachrichtigung', {
        description: preferences.persist
          ? 'So werden Ihre Benachrichtigungen angezeigt. Schließen Sie diese mit dem X-Button.'
          : 'So werden Ihre Benachrichtigungen angezeigt.',
        duration: preferences.persist ? Infinity : preferences.duration,
        position: preferences.position,
        closeButton: true,
      });
      if (preferences.soundEnabled) {
        playNotificationSound(preferences.soundName, preferences.soundVolume);
      }
    }, 150);
  };

  const handleCustomSoundUpload = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 500 * 1024) {
      notify.error('Datei zu groß', { description: 'Maximale Größe: 500 KB' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (): void => {
      const dataUrl = reader.result as string;
      saveCustomSound(dataUrl);
      setCustomSoundLoaded(true);
      setPreferences({ soundName: 'custom' });
      notify.success('Eigener Ton gespeichert');
    };
    reader.readAsDataURL(file);

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveCustomSound = (): void => {
    removeCustomSound();
    setCustomSoundLoaded(false);
    if (preferences.soundName === 'custom') {
      setPreferences({ soundName: 'ping' });
    }
    notify.success('Eigener Ton entfernt');
  };

  const setCategoryToastEnabled = (category: string, enabled: boolean): void => {
    const disabled = preferences.disabledToastCategories.filter((entry: string) => entry !== category);
    setPreferences({ disabledToastCategories: enabled ? disabled : [...disabled, category] });
  };

  const setCategorySound = (category: string, value: string): void => {
    const next = { ...preferences.categorySounds };
    if (value === 'default') {
      delete next[category];
    } else {
      next[category] = value as SoundName;
    }
    setPreferences({ categorySounds: next });
  };

  const setPriorityToastEnabled = (priority: ToastPriority, enabled: boolean): void => {
    if (priority === 'urgent') return;
    const disabled = preferences.disabledToastPriorities.filter((entry: ToastPriority) => entry !== priority);
    setPreferences({ disabledToastPriorities: enabled ? disabled : [...disabled, priority] });
  };

  return (
    <div className="space-y-6">
      {/* Position & Size */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Monitor className="h-5 w-5" />
            Darstellung
          </CardTitle>
          <CardDescription>Position und Größe der Benachrichtigungen</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Visual preview */}
          <PositionPreviewBox position={preferences.position} size={preferences.size} />

          <div className="space-y-3">
            <Label>Position</Label>
            <RadioGroup
              value={preferences.position}
              onValueChange={(value: string) => {
                if (isNotificationPosition(value)) {
                  setPreferences({ position: value });
                }
              }}
              className="grid grid-cols-3 gap-3"
            >
              <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer">
                <RadioGroupItem value="top-right" id="pos-top-right" />
                <Label htmlFor="pos-top-right" className="flex items-center gap-1.5 cursor-pointer font-normal text-sm">
                  <ArrowUpRight className="h-4 w-4" />
                  Oben rechts
                </Label>
              </div>
              <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer">
                <RadioGroupItem value="top-center" id="pos-top-center" />
                <Label htmlFor="pos-top-center" className="flex items-center gap-1.5 cursor-pointer font-normal text-sm">
                  <ArrowUp className="h-4 w-4" />
                  Oben Mitte
                </Label>
              </div>
              <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer">
                <RadioGroupItem value="bottom-right" id="pos-bottom-right" />
                <Label htmlFor="pos-bottom-right" className="flex items-center gap-1.5 cursor-pointer font-normal text-sm">
                  <ArrowDownRight className="h-4 w-4" />
                  Unten rechts
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label>Größe</Label>
            <RadioGroup
              value={preferences.size}
              onValueChange={(value: string) => {
                if (isNotificationSize(value)) {
                  setPreferences({ size: value });
                }
              }}
              className="grid grid-cols-2 gap-3"
            >
              <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer">
                <RadioGroupItem value="normal" id="size-normal" />
                <Label htmlFor="size-normal" className="cursor-pointer font-normal">Normal</Label>
              </div>
              <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer">
                <RadioGroupItem value="large" id="size-large" />
                <Label htmlFor="size-large" className="cursor-pointer font-normal">Groß</Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label>Anzeigedauer</Label>
            <div className="flex items-center gap-3">
              <Select
                value={preferences.persist ? 'persist' : String(preferences.duration)}
                onValueChange={(value: string) => {
                  if (value === 'persist') {
                    setPreferences({ persist: true });
                  } else {
                    setPreferences({ persist: false, duration: Number(value) });
                  }
                }}
              >
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3000">3 Sekunden</SelectItem>
                  <SelectItem value="5000">5 Sekunden</SelectItem>
                  <SelectItem value="8000">8 Sekunden</SelectItem>
                  <SelectItem value="10000">10 Sekunden</SelectItem>
                  <SelectItem value="persist">Nicht ausblenden</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {preferences.persist && (
              <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                Benachrichtigungen bleiben sichtbar, bis Sie diese manuell mit dem X-Button schließen.
              </p>
            )}
          </div>

          <Button variant="outline" onClick={handlePreview} className="w-full">
            <Play className="h-4 w-4 mr-2" />
            Vorschau anzeigen
          </Button>
        </CardContent>
      </Card>

      {/* Sound */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {preferences.soundEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            Töne
          </CardTitle>
          <CardDescription>Benachrichtigungstöne konfigurieren</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <Label>Ton aktiviert</Label>
            <Switch
              checked={preferences.soundEnabled}
              onCheckedChange={(checked: boolean) => setPreferences({ soundEnabled: checked })}
            />
          </div>

          {preferences.soundEnabled && (
            <>
              <div className="space-y-3">
                <Label>Ton auswählen</Label>
                <div className="space-y-2">
                  {NOTIFICATION_SOUNDS.map((sound) => {
                    // Hide custom option if no custom sound uploaded
                    if (sound.value === 'custom' && !customSoundLoaded) return null;

                    return (
                      <div
                        key={sound.value}
                        className={cn(
                          "flex items-center justify-between p-3 border rounded-lg cursor-pointer transition-colors",
                          preferences.soundName === sound.value
                            ? "border-primary bg-primary/5"
                            : "hover:bg-muted/50"
                        )}
                        onClick={() => setPreferences({ soundName: sound.value })}
                      >
                        <span className="text-sm">{sound.label}</span>
                        <div className="flex items-center gap-1">
                          {sound.value === 'custom' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={(event: MouseEvent<HTMLButtonElement>): void => {
                                event.stopPropagation();
                                handleRemoveCustomSound();
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={(event: MouseEvent<HTMLButtonElement>): void => {
                              event.stopPropagation();
                              playNotificationSound(sound.value, preferences.soundVolume);
                            }}
                          >
                            <Play className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Custom sound upload */}
                <div className="pt-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg"
                    className="hidden"
                    onChange={handleCustomSoundUpload}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    {customSoundLoaded ? 'Eigenen Ton ersetzen' : 'Eigenen Ton hochladen'}
                  </Button>
                  <p className="text-xs text-muted-foreground mt-1.5">
                    MP3, WAV oder OGG · max. 500 KB
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <Label>Lautstärke</Label>
                <div className="flex items-center gap-3">
                  <VolumeX className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  <Slider
                    value={[preferences.soundVolume * 100]}
                    onValueChange={(values: number[]) => {
                      const [volume = 0] = values;
                      setPreferences({ soundVolume: volume / 100 });
                    }}
                    max={100}
                    step={5}
                    className="flex-1"
                  />
                  <Volume2 className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Unterbrechungen: wann ein Toast erscheint und wann nur die Zentrale */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BellOff className="h-5 w-5" />
            Unterbrechungen
          </CardTitle>
          <CardDescription>
            Wann Meldungen als Toast erscheinen. In der Benachrichtigungszentrale bleiben sie immer erhalten.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="toast-scope">Toasts anzeigen</Label>
            <Select
              value={preferences.toastScope}
              onValueChange={(value: string) => {
                if (value === 'all' || value === 'important') {
                  setPreferences({ toastScope: value });
                }
              }}
            >
              <SelectTrigger id="toast-scope" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle Meldungen</SelectItem>
                <SelectItem value="important">Nur wichtige Meldungen</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Übrige Meldungen erscheinen ausschließlich in der Benachrichtigungszentrale.
            </p>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <Label>Fokusmodus</Label>
              <p className="text-xs text-muted-foreground">
                Keine Toasts für normale Meldungen; dringende erscheinen weiterhin.
              </p>
            </div>
            <Switch
              checked={preferences.focusMode}
              onCheckedChange={(checked: boolean) => setPreferences({ focusMode: checked })}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Label>Ruhezeiten</Label>
                <p className="text-xs text-muted-foreground">
                  In diesem Zeitraum bleiben normale Meldungen still; dringende erscheinen weiterhin.
                </p>
              </div>
              <Switch
                checked={preferences.quietHoursEnabled}
                onCheckedChange={(checked: boolean) => setPreferences({ quietHoursEnabled: checked })}
              />
            </div>

            {preferences.quietHoursEnabled && (
              <div className="flex items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="quiet-hours-start" className="text-xs text-muted-foreground">Von</Label>
                  <Input
                    id="quiet-hours-start"
                    type="time"
                    value={preferences.quietHoursStart}
                    onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                      setPreferences({ quietHoursStart: event.target.value });
                    }}
                    className="w-32"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="quiet-hours-end" className="text-xs text-muted-foreground">Bis</Label>
                  <Input
                    id="quiet-hours-end"
                    type="time"
                    value={preferences.quietHoursEnd}
                    onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                      setPreferences({ quietHoursEnd: event.target.value });
                    }}
                    className="w-32"
                  />
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
            Dringende Meldungen erscheinen auch in Ruhezeiten, im Fokusmodus und bei geschlossenem Fenster.
          </p>
        </CardContent>
      </Card>

      {/* Vertraulichkeit: parlamentarische Inhalte bei Freigaben schützen */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5" />
            Vertraulichkeit
          </CardTitle>
          <CardDescription>
            Vertrauliche Meldungen erscheinen bei Präsentationen und Bildschirmfreigaben ohne Inhalte.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="privacy-mode">Schutz vertraulicher Inhalte</Label>
            <Select
              value={preferences.privacyMode}
              onValueChange={(value: string) => {
                if (value === 'auto' || value === 'always' || value === 'off') {
                  setPreferences({ privacyMode: value });
                }
              }}
            >
              <SelectTrigger id="privacy-mode" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatisch ohne Fensterfokus oder im Vollbild</SelectItem>
                <SelectItem value="always">Immer</SelectItem>
                <SelectItem value="off">Aus</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
Ohne Fensterfokus oder im Vollbild zeigen alle Hinweise nur „Vertrauliche Meldung“; „Immer“ schützt vertrauliche Meldungen auch im eigenen Fenster. Die Details bleiben in der Benachrichtigungszentrale.
            </p>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <Label>Präsentationsmodus</Label>
              <p className="text-xs text-muted-foreground">
                Alle Toasts erscheinen ohne Inhalte – auch bei Bildschirmfreigaben ohne Vollbild.
              </p>
            </div>
            <Switch
              checked={preferences.presentationMode}
              onCheckedChange={(checked: boolean) => setPreferences({ presentationMode: checked })}
            />
          </div>

          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
            Auch ein geschützter Hinweis bleibt ungelesen in der Zentrale. Dringende Meldungen erscheinen weiterhin, dann ebenfalls ohne Details.
          </p>
        </CardContent>
      </Card>

      {/* Kategorien und Prioritäten: differenzierte Regeln je Fachbereich */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="h-5 w-5" />
            Kategorien &amp; Prioritäten
          </CardTitle>
          <CardDescription>
            Je Fachbereich und Priorität festlegen, was als Toast erscheint und wie es klingt.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <div>
              <Label>Fachbereiche</Label>
              <p className="text-xs text-muted-foreground">
                Ohne Toast erscheint der Fachbereich nur in der Benachrichtigungszentrale.
              </p>
            </div>
            <div className="divide-y rounded-lg border">
              {NOTIFICATION_CATEGORIES.map((category) => {
                const meta = NOTIFICATION_CATEGORY_META[category];
                const Icon = meta.icon;
                return (
                  <div key={category} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden />
                      <span className="text-sm truncate">{meta.label}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {preferences.soundEnabled && (
                        <Select
                          value={preferences.categorySounds[category] ?? 'default'}
                          onValueChange={(value: string) => setCategorySound(category, value)}
                        >
                          <SelectTrigger className="h-8 w-36" aria-label={`Ton für ${meta.label}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="default">Standardton</SelectItem>
                            {NOTIFICATION_SOUNDS
                              .filter((sound) => sound.value !== 'custom' || customSoundLoaded)
                              .map((sound) => (
                                <SelectItem key={sound.value} value={sound.value}>{sound.label}</SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      )}
                      <Switch
                        checked={isCategoryToastEnabled(preferences, category)}
                        onCheckedChange={(checked: boolean) => setCategoryToastEnabled(category, checked)}
                        aria-label={`Toast für ${meta.label}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <Label>Prioritäten</Label>
              <p className="text-xs text-muted-foreground">
                Dringende Meldungen erscheinen immer und lassen sich nicht abschalten.
              </p>
            </div>
            <div className="divide-y rounded-lg border">
              {TOAST_PRIORITIES.map((priority) => (
                <div key={priority} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-sm">{TOAST_PRIORITY_LABELS[priority]}</span>
                  <Switch
                    checked={priority === 'urgent' || isPriorityToastEnabled(preferences, priority)}
                    disabled={priority === 'urgent'}
                    onCheckedChange={(checked: boolean) => setPriorityToastEnabled(priority, checked)}
                    aria-label={`Toast für Priorität ${TOAST_PRIORITY_LABELS[priority]}`}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-1">
              <Label htmlFor="persistent-from-priority">Dauerhaft anzeigen</Label>
              <Select
                value={preferences.persistentFromPriority}
                onValueChange={(value: string) => {
                  if (value === 'off' || value === 'high' || value === 'urgent') {
                    setPreferences({ persistentFromPriority: value });
                  }
                }}
              >
                <SelectTrigger id="persistent-from-priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">Automatisch schließen</SelectItem>
                  <SelectItem value="high">Ab hoher Priorität stehen lassen</SelectItem>
                  <SelectItem value="urgent">Nur dringende stehen lassen</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Stehen gelassene Hinweise verschwinden erst, wenn Sie sie schließen.
              </p>
            </div>
          </div>

          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
            Abgeschaltete Kategorien und Prioritäten bleiben in der Zentrale erhalten und zählen als ungelesen.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function NotificationsPage(): JSX.Element {
  const {
    notifications,
    unreadCount,
    totalCount,
    page,
    pageSize,
    filters,
    setPage,
    setFilters,
    loading,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<NotificationsPageTab>('all');
  // Das Eingabefeld bleibt sofort bedienbar; gesucht wird serverseitig, deshalb
  // erst nach kurzer Pause, damit nicht jede Tasteneingabe eine Abfrage auslöst.
  const [searchQuery, setSearchQuery] = useState(filters.search);
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  // Aus einem Toast heraus geöffnet: /notifications?notification=<id>.
  const [focusedNotificationId, setFocusedNotificationId] = useState<string | null>(null);
  const focusedScrollRef = useRef<string | null>(null);

  // Wer die Zentrale offen hat, sieht neue Meldungen hier – kein zusätzlicher Toast.
  useEffect(() => registerInboxSurface(), []);

  // Der Eintrag wird gezeigt und hervorgehoben, aber ausdrücklich nicht als
  // gelesen markiert: Das Schließen eines Toasts ändert keinen Lesestatus.
  useEffect(() => {
    const requestedId = new URLSearchParams(window.location.search).get('notification');
    if (!requestedId) return;

    setFocusedNotificationId(requestedId);
    setActiveTab('all');
    setSearchQuery('');
    setFilters({ status: 'all', search: '' });
    setPage(1);
  }, [setFilters, setPage]);

  useEffect(() => {
    if (!focusedNotificationId) return;

    if (focusedScrollRef.current !== focusedNotificationId) {
      const element = document.getElementById(`notification-${focusedNotificationId}`);
      if (element) {
        focusedScrollRef.current = focusedNotificationId;
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    // Nach kurzer Hervorhebung wieder in den ruhigen Zustand.
    const timer = setTimeout(() => setFocusedNotificationId(null), 5000);
    return () => clearTimeout(timer);
  }, [focusedNotificationId, notifications]);

  useEffect(() => {
    const timer = setTimeout(() => setFilters({ search: searchQuery }), 300);
    return () => clearTimeout(timer);
  }, [searchQuery, setFilters]);

  const notificationsStatusText = useMemo(() => {
    if (totalCount === 0) {
      return 'Keine Benachrichtigungen gefunden.';
    }
    const parts = [`${notifications.length} von ${totalCount} Benachrichtigungen auf Seite ${page} von ${pageCount} sichtbar.`];
    if (filters.search.trim()) {
      parts.push(`Suchbegriff: ${filters.search.trim()}.`);
    }
    if (filters.status !== 'all') {
      parts.push(`Filter: ${filters.status === 'unread' ? 'Ungelesen' : 'Gelesen'}.`);
    }
    return parts.join(' ');
  }, [notifications.length, totalCount, page, pageCount, filters.search, filters.status]);

  return (
    <div className="p-6">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground mb-2">Benachrichtigungen</h1>
          <p className="text-muted-foreground">
            Alle Benachrichtigungen und Einstellungen
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={(value: string) => {
          if (isNotificationsPageTab(value)) {
            setActiveTab(value);
          }
        }}>
          <TabsList className="mb-6">
            <TabsTrigger value="all" className="gap-2">
              <Bell className="h-4 w-4" />
              Alle Benachrichtigungen
              {unreadCount > 0 && (
                <Badge variant="destructive" className="text-xs ml-1">{unreadCount}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-2">
              <Settings className="h-4 w-4" />
              Einstellungen
            </TabsTrigger>
          </TabsList>

          <TabsContent value="all">
            {/* Filters */}
            <div className="flex items-center gap-3 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Benachrichtigungen durchsuchen..."
                  value={searchQuery}
                  onChange={(event: ChangeEvent<HTMLInputElement>): void => setSearchQuery(event.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={filters.status} onValueChange={(value: string) => {
                if (isNotificationFilterStatus(value)) {
                  setFilters({ status: value });
                }
              }}>
                <SelectTrigger className="w-40">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle</SelectItem>
                  <SelectItem value="unread">Ungelesen</SelectItem>
                  <SelectItem value="read">Gelesen</SelectItem>
                </SelectContent>
              </Select>
              {unreadCount > 0 && (
                <Button variant="outline" size="sm" onClick={markAllAsRead}>
                  <CheckCheck className="h-4 w-4 mr-1" />
                  Alle lesen
                </Button>
              )}
            </div>
            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {notificationsStatusText}
            </p>

            {/* Notification list */}
            <Card>
              <CardContent className="p-0">
                {notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Bell className="h-10 w-10 text-muted-foreground mb-3" />
                    <p className="text-muted-foreground">
                      {filters.status !== 'all' || filters.search.trim()
                        ? 'Keine Benachrichtigungen gefunden'
                        : 'Keine Benachrichtigungen vorhanden'}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y">
                    {notifications.map((notification: Notification) => {
                      const Icon = getNotificationIcon(notification.notification_types?.name || 'default');
                      const notificationData = notification.data ?? null;
                      return (
                        <div
                          key={notification.id}
                          id={`notification-${notification.id}`}
                          className={cn(
                            "flex items-start gap-3 p-4 hover:bg-accent cursor-pointer transition-colors group scroll-mt-24",
                            !notification.is_read && "bg-accent/5",
                            focusedNotificationId === notification.id && "ring-2 ring-inset ring-primary"
                          )}
                          onClick={() => {
                            if (!notification.is_read) markAsRead(notification.id);
                            const path = buildDeepLinkPath(notification);
                            const target = new URL(path, window.location.href);
                            if (target.origin !== window.location.origin) {
                              window.location.assign(target.href);
                              return;
                            }
                            navigate(target.pathname + target.search + target.hash);
                          }}
                        >
                          <div className={cn(
                            "p-2 rounded-full flex-shrink-0 mt-0.5",
                            notification.is_read ? "bg-muted" : "bg-primary/10"
                          )}>
                            <Icon className={cn("h-4 w-4", notification.is_read ? "text-muted-foreground" : "text-primary")} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className={cn("text-sm leading-tight", !notification.is_read && "font-medium")}>
                                {notification.title}
                              </h4>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {!notification.is_read && <div className="h-2 w-2 bg-primary rounded-full" />}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                                  onClick={(event: MouseEvent<HTMLButtonElement>): void => { event.stopPropagation(); void deleteNotification(notification.id); }}
                                >
                                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                                </Button>
                              </div>
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">{notification.message}</p>
                            <DecisionQuickResponse
                              notification={notification}
                              onDone={() => { if (!notification.is_read) void markAsRead(notification.id); }}
                            />
                            <div className="flex flex-col gap-0.5 mt-2">
                              <span className="text-xs text-muted-foreground">
                                {format(new Date(notification.created_at), "dd.MM.yyyy 'um' HH:mm", { locale: de })}
                                {' · '}
                                {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true, locale: de })}
                              </span>
                              {notificationData?.source === 'automation_rule' && notificationData.rule_id && (
                                <button
                                  className="text-xs text-muted-foreground underline hover:text-primary text-left"
                                  onClick={(event: MouseEvent<HTMLButtonElement>): void => {
                                    event.stopPropagation();
                                    navigate(buildAdminHref("automation", "rules"));
                                  }}
                                >
                                  Warum diese Benachrichtigung?
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Serverseitiges Blättern: die Zahlen kommen aus der Datenbank. */}
            <div className="flex items-center justify-between gap-3 mt-4">
              <p className="text-xs text-muted-foreground">
                {totalCount === 0
                  ? 'Keine Benachrichtigungen'
                  : `Seite ${page} von ${pageCount} · ${totalCount} ${totalCount === 1 ? 'Benachrichtigung' : 'Benachrichtigungen'}`}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page - 1)}
                  disabled={loading || page <= 1}
                >
                  <ArrowDownRight className="h-4 w-4 mr-1 rotate-45" />
                  Zurück
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page + 1)}
                  disabled={loading || page >= pageCount}
                >
                  Weiter
                  <ArrowUpRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="settings">
            <div className="space-y-6">
              <NotificationDisplaySettings />
              <NotificationSettings />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default NotificationsPage;
