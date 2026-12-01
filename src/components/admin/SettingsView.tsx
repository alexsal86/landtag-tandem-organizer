import { useState, useEffect } from "react";
import type { ChangeEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTheme } from "next-themes";
import { SunflowerThemeToggle } from "@/components/ui/sunflower-theme-toggle";
import { Monitor, Moon, Sun, Shield, Globe, User, Calendar, ClipboardList, Eye, EyeOff } from "lucide-react";
import { NotificationSettings } from "@/components/notifications/NotificationSettings";
import { ExternalCalendarSettings } from "@/features/calendar/components/ExternalCalendarSettings";
import { TwoFactorSettings } from "./TwoFactorSettings";
import { SidebarPreferencesCard } from "@/components/settings/SidebarPreferencesCard";
import { AppointmentFocusPreferencesCard } from "@/components/settings/AppointmentFocusPreferencesCard";
import { ActiveSessionsCard } from "@/components/account/ActiveSessionsCard";
import { DecisionArchiveSettings } from "@/components/administration/DecisionArchiveSettings";
import { CelebrationSettingsCard } from "@/components/administration/CelebrationSettingsCard";
import { MatrixSettings } from "./MatrixSettings";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AutoStatusDetection } from "@/components/status/AutoStatusDetection";
import { useMyWorkSettings, BadgeDisplayMode } from "@/hooks/useMyWorkSettings";
import { debugConsole } from "@/utils/debugConsole";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { notify } from "@/lib/notify";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

const settingsTabs = [
  ["erscheinungsbild", "Erscheinungsbild"],
  ["allgemein", "Allgemein"],
  ["kommunikation", "Kommunikation"],
  ["termine", "Termine"],
  ["sicherheit", "Sicherheit"],
] as const;

export function SettingsView(): React.JSX.Element {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab = settingsTabs.find(([value]) => value === requestedTab)?.[0] ?? "erscheinungsbild";
  const { user } = useAuth();
  const { role } = useResolvedUserRole();

  const [autoSave, setAutoSave] = useState<boolean>(true);
  const [language, setLanguage] = useState<string>("de");
  const [timezone, setTimezone] = useState<string>("Europe/Berlin");
  const [userProfile, setUserProfile] = useState<Pick<ProfileRow, "avatar_url" | "display_name"> | null>(null);

  // Password change state
  const [passwordDialogOpen, setPasswordDialogOpen] = useState<boolean>(false);
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [changingPassword, setChangingPassword] = useState<boolean>(false);

  // My Work Settings
  const { badgeDisplayMode, updateBadgeDisplayMode, isLoading: myWorkSettingsLoading } = useMyWorkSettings();

  const roleLabels: Record<string, string> = {
    super_admin: "Super-Admin",
    admin: "Administrator",
    abgeordneter: "Abgeordneter",
    moderator: "Moderator",
    user: "Benutzer",
    mitarbeiter: "Mitarbeiter",
    praktikant: "Praktikant",
    bueroleitung: "Büroleitung",
  };
  const userRole = role ? roleLabels[role] || role : "Benutzer";

  useEffect((): void => {
    if (!user?.id) return;
    const loadUserData = async (): Promise<void> => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("avatar_url, display_name")
        .eq("user_id", user.id)
        .maybeSingle();
      setUserProfile(profile);
    };
    void loadUserData();
  }, [user]);

  const handleChangePassword = async (): Promise<void> => {
    if (newPassword !== confirmPassword) {
      notify.error("Fehler", {
        description: "Die Passwörter stimmen nicht überein."
      });
      return;
    }

    if (newPassword.length < 8) {
      notify.error("Fehler", {
        description: "Das Passwort muss mindestens 8 Zeichen haben."
      });
      return;
    }

    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      notify.success("Passwort geändert", {
        description: "Ihr Passwort wurde erfolgreich aktualisiert."
      });

      setPasswordDialogOpen(false);
      setNewPassword("");
      setConfirmPassword("");
    } catch (error: unknown) {
      debugConsole.error('Password change error:', error);
      notify.error("Fehler", {
        description: error instanceof Error ? error.message : "Passwort konnte nicht geändert werden."
});
    } finally {
      setChangingPassword(false);
    }
  };

  const themeOptions = [
    { value: "light", label: "Hell", icon: Sun },
    { value: "dark", label: "Dunkel", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="min-h-screen bg-gradient-subtle p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Einstellungen</h1>
          <p className="text-muted-foreground">
            Verwalten Sie Ihre Systemeinstellungen und Präferenzen
          </p>
        </div>
        <Tabs value={tab} activationMode="manual" onValueChange={(value) => setSearchParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set("tab", value);
          return next;
        })}>
          <TabsList aria-label="Persönliche Einstellungen" className="h-auto w-full flex-wrap justify-start gap-1">
            {settingsTabs.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="erscheinungsbild" className="mt-4 space-y-4">
            <Card className="bg-card shadow-card border-border">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Monitor className="h-5 w-5" />
                  Darstellung
                </CardTitle>
                <CardDescription>
                  Passen Sie das Aussehen der Anwendung an
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="theme">Design-Modus</Label>
                  <div className="flex items-center gap-3 py-2">
                    <SunflowerThemeToggle />
                    <span className="text-sm text-muted-foreground">Hell / Dunkel</span>
                  </div>
                  <Select value={theme} onValueChange={setTheme}>
                    <SelectTrigger id="theme">
                      <SelectValue placeholder="Design auswählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {themeOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          <div className="flex items-center gap-2">
                            <option.icon className="h-4 w-4" />
                            {option.label}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
            <SidebarPreferencesCard />
            <Card className="bg-card shadow-card border-border">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5" />
                  Meine Arbeit
                </CardTitle>
                <CardDescription>
                  Einstellungen für die Anzeige in "Meine Arbeit"
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="badge-display-mode">Tab-Badge Anzeige</Label>
                  <Select
                    value={badgeDisplayMode}
                    onValueChange={(value) => {
                      updateBadgeDisplayMode(value as BadgeDisplayMode);
                      notify.success("Einstellung gespeichert", {
                        description: value === 'new'
                          ? "Badges zeigen jetzt nur neue Elemente an."
                          : "Badges zeigen jetzt die Gesamtzahl an."
                      });
                    }}
                    disabled={myWorkSettingsLoading}
                  >
                    <SelectTrigger id="badge-display-mode">
                      <SelectValue placeholder="Auswählen..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">
                        <div className="flex flex-col items-start">
                          <span>Nur neue Elemente anzeigen (Standard)</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="total">
                        <div className="flex flex-col items-start">
                          <span>Gesamtzahl der Elemente anzeigen</span>
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground">
                    Wählen Sie, ob die Badges die Anzahl neuer oder aller Elemente anzeigen sollen.
                    Bei "Nur neue Elemente" wird die Zahl nach dem Besuch eines Tabs zurückgesetzt.
                  </p>
                </div>
              </CardContent>
            </Card>
            <CelebrationSettingsCard />
          </TabsContent>
          <TabsContent value="allgemein" className="mt-4 space-y-4">
            <Card>
              <CardHeader><CardTitle>Allgemein</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="language">Sprache</Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger id="language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="de">
                        <div className="flex items-center gap-2">
                          <Globe className="h-4 w-4" />
                          Deutsch
                        </div>
                      </SelectItem>
                      <SelectItem value="en">
                        <div className="flex items-center gap-2">
                          <Globe className="h-4 w-4" />
                          English
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="timezone">Zeitzone</Label>
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger id="timezone">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Europe/Berlin">Europa/Berlin</SelectItem>
                      <SelectItem value="Europe/Vienna">Europa/Wien</SelectItem>
                      <SelectItem value="Europe/Zurich">Europa/Zürich</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="auto-save">Automatisches Speichern</Label>
                    <p className="text-sm text-muted-foreground">
                      Änderungen automatisch speichern
                    </p>
                  </div>
                  <Switch
                    id="auto-save"
                    checked={autoSave}
                    onCheckedChange={setAutoSave}
                  />
                </div>
              </CardContent>
            </Card>
            <AutoStatusDetection />
          </TabsContent>
          <TabsContent value="kommunikation" className="mt-4 space-y-4">
            <NotificationSettings />
            <MatrixSettings />
          </TabsContent>
          <TabsContent value="termine" className="mt-4 space-y-4">
            <Card className="bg-card shadow-card border-border">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5" />
                  Externe Kalender
                </CardTitle>
                <CardDescription>
                  Verwalten Sie Ihre Google Calendar, Outlook und andere ICS-Kalender Integration
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ExternalCalendarSettings />
              </CardContent>
            </Card>
            <AppointmentFocusPreferencesCard />
          </TabsContent>
          <TabsContent value="sicherheit" className="mt-4 space-y-4">
            <Card>
              <CardHeader><CardTitle>Profil und Passwort</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Benutzerprofil</Label>
                  <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={userProfile?.avatar_url ?? undefined} />
                      <AvatarFallback>
                        {userProfile?.display_name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'U'}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium">{userProfile?.display_name || user?.email}</p>
                      <p className="text-sm text-muted-foreground">{userRole}</p>
                    </div>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate("/profile/edit")}
                >
                  <User className="h-4 w-4 mr-2" />
                  Profil bearbeiten
                </Button>
                <Button variant="outline" className="w-full" onClick={() => setPasswordDialogOpen(true)}>
                  <Shield className="h-4 w-4 mr-2" />
                  Passwort ändern
                </Button>
              </CardContent>
            </Card>
            <TwoFactorSettings />
            <DecisionArchiveSettings />
            <ActiveSessionsCard />
            <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Passwort ändern</DialogTitle>
                  <DialogDescription>
                    Geben Sie ein neues Passwort ein. Das Passwort muss mindestens 8 Zeichen lang sein.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="new-password">Neues Passwort</Label>
                    <div className="relative">
                      <Input
                        id="new-password"
                        type={showPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={(e: ChangeEvent<HTMLInputElement>): void => setNewPassword(e.target.value)}
                        placeholder="Mindestens 8 Zeichen"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                        onClick={(): void => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">Passwort bestätigen</Label>
                    <Input
                      id="confirm-password"
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e: ChangeEvent<HTMLInputElement>): void => setConfirmPassword(e.target.value)}
                      placeholder="Passwort wiederholen"
                    />
                  </div>
                  {newPassword && confirmPassword && newPassword !== confirmPassword && (
                    <p className="text-sm text-destructive">Die Passwörter stimmen nicht überein.</p>
                  )}
                  {newPassword && newPassword.length > 0 && newPassword.length < 8 && (
                    <p className="text-sm text-destructive">Das Passwort muss mindestens 8 Zeichen haben.</p>
                  )}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={(): void => {
                    setPasswordDialogOpen(false);
                    setNewPassword("");
                    setConfirmPassword("");
                  }}>
                    Abbrechen
                  </Button>
                  <Button
                    onClick={handleChangePassword}
                    disabled={changingPassword || newPassword.length < 8 || newPassword !== confirmPassword}
                  >
                    {changingPassword ? "Speichern..." : "Passwort speichern"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
