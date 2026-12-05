import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Save, User, Upload } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { ImageCropper } from "@/components/ui/ImageCropper";
import { debugConsole } from "@/utils/debugConsole";
import { notify } from "@/lib/notify";

interface ProfileData {
  display_name: string;
  bio: string;
  avatar_url: string;
  office_phone: string;
  mobile_phone: string;
}

export function EditProfile() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  
  const [formData, setFormData] = useState<ProfileData>({
    display_name: "",
    bio: "",
    avatar_url: "",
    office_phone: "",
    mobile_phone: "",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Image cropper state
  const [imageToEdit, setImageToEdit] = useState<string | null>(null);
  const [cropperOpen, setCropperOpen] = useState(false);

  useEffect(() => {
    if (user) {
      fetchProfile();
    }
  }, [user]);

  const fetchProfile = async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name, bio, avatar_url, office_phone, mobile_phone')
        .eq('user_id', user!.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setFormData({
          display_name: data.display_name || "",
          bio: data.bio || "",
          avatar_url: data.avatar_url || "",
          office_phone: data.office_phone || "",
          mobile_phone: data.mobile_phone || "",
        });
      }
    } catch (error) {
      debugConsole.error('Error fetching profile:', error);
      notify.error("Fehler", {
        description: "Profil konnte nicht geladen werden."
});
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (field: keyof ProfileData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      notify.error("Fehler", {
        description: "Bitte wählen Sie eine Bilddatei aus."
});
      return;
    }

    // Validate file size (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      notify.error("Fehler", {
        description: "Die Datei ist zu groß. Maximale Größe: 5MB."
});
      return;
    }

    // Read file and open cropper
    const reader = new FileReader();
    reader.onload = () => {
      setImageToEdit(reader.result as string);
      setCropperOpen(true);
    };
    reader.readAsDataURL(file);
    
    // Reset file input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    if (!user) return;
    
    setCropperOpen(false);
    setImageToEdit(null);
    setIsUploading(true);

    try {
      // Delete old avatars first
      const { data: existingFiles } = await supabase.storage
        .from('avatars')
        .list(user.id);

      if (existingFiles && existingFiles.length > 0) {
        await supabase.storage
          .from('avatars')
          .remove(existingFiles.map((f: Record<string, any>) => `${user.id}/${f.name}`));
      }

      // Upload with unique timestamp-based filename
      const fileName = `${user.id}/avatar_${Date.now()}.webp`;
      
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, croppedBlob, { 
          contentType: 'image/webp' 
        });

      if (uploadError) throw uploadError;

      // Get URL with cache-buster
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName);

      const urlWithCacheBust = `${publicUrl}?t=${Date.now()}`;
      
      setFormData(prev => ({
        ...prev,
        avatar_url: urlWithCacheBust
      }));

      notify.success("Bild hochgeladen", {
        description: "Ihr Profilbild wurde erfolgreich hochgeladen."
});

    } catch (error: unknown) {
      debugConsole.error('Error uploading file:', error);
      const msg = error instanceof Error ? error.message : '';
      const errorMessage = msg?.includes('bucket') || msg?.includes('Bucket')
        ? "Der Avatar-Speicher ist nicht konfiguriert. Bitte kontaktieren Sie den Administrator."
        : "Das Bild konnte nicht hochgeladen werden. Bitte versuchen Sie es erneut.";
      notify.error("Upload-Fehler", {
        description: errorMessage
});
    } finally {
      setIsUploading(false);
    }
  };

  const handleCropCancel = () => {
    setCropperOpen(false);
    setImageToEdit(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!user) {
      notify.error("Fehler", {
        description: "Sie müssen angemeldet sein, um Ihr Profil zu bearbeiten."
});
      return;
    }

    setIsSubmitting(true);
    
    try {
      // Check if profile exists first
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', user.id)
        .single();

      let error;
      
      if (existingProfile) {
        // Update existing profile
        const { error: updateError } = await supabase
          .from('profiles')
          .update({
            display_name: formData.display_name || null,
            bio: formData.bio || null,
            avatar_url: formData.avatar_url || null,
            office_phone: formData.office_phone.trim() || null,
            mobile_phone: formData.mobile_phone.trim() || null,
          })
          .eq('user_id', user.id);
        error = updateError;
      } else {
        // Insert new profile
        const { error: insertError } = await supabase
          .from('profiles')
          .insert([{
            user_id: user.id,
            display_name: formData.display_name || null,
            bio: formData.bio || null,
            avatar_url: formData.avatar_url || null,
            office_phone: formData.office_phone.trim() || null,
            mobile_phone: formData.mobile_phone.trim() || null,
            tenant_id: currentTenant?.id || 'default-tenant-id'
          }]);
        error = insertError;
      }

      if (error) throw error;

      notify.success("Profil aktualisiert", {
        description: "Ihre Profilinformationen wurden erfolgreich gespeichert."
});
      
      navigate("/");
    } catch (error) {
      debugConsole.error('Error updating profile:', error);
      notify.error("Fehler", {
        description: "Profil konnte nicht aktualisiert werden. Bitte versuchen Sie es erneut."
});
    } finally {
      setIsSubmitting(false);
    }
  };

  const getInitials = (name: string) => {
    if (!name) return user?.email?.charAt(0).toUpperCase() || "U";
    return name.split(" ").map(n => n[0]).join("").toUpperCase();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-subtle p-6 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Profil wird geladen...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      {/* Header */}
      <div className="bg-card border-b border-border p-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-4 mb-4">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => navigate("/settings")}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück zu Einstellungen
            </Button>
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2">Profil bearbeiten</h1>
            <p className="text-muted-foreground">
              Verwalten Sie Ihre persönlichen Informationen
            </p>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-4xl mx-auto p-6">
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Main Form */}
            <div className="lg:col-span-2 space-y-6">
              {/* Profilbild */}
              <Card className="bg-card shadow-card border-border">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-5 w-5 text-primary" />
                    Profilbild
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-6">
                    <Avatar className="w-20 h-20">
                      <AvatarImage src={formData.avatar_url} />
                      <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                        {getInitials(formData.display_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="space-y-3 flex-1">
                      <div>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploading}
                          className="gap-2"
                        >
                          <Upload className="h-4 w-4" />
                          {isUploading ? "Wird hochgeladen..." : "Bild hochladen"}
                        </Button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                        <p className="text-sm text-muted-foreground mt-1">
                          Nach Auswahl können Sie den Bildausschnitt anpassen
                        </p>
                      </div>
                      
                      <div className="space-y-2">
                        <Label htmlFor="avatar_url">Oder Avatar URL eingeben</Label>
                        <Input
                          id="avatar_url"
                          placeholder="https://beispiel.com/avatar.jpg"
                          value={formData.avatar_url}
                          onChange={(e) => handleInputChange("avatar_url", e.target.value)}
                        />
                        <p className="text-sm text-muted-foreground">
                          Alternativ können Sie eine URL zu Ihrem Profilbild eingeben
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Persönliche Informationen */}
              <Card className="bg-card shadow-card border-border">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-5 w-5 text-primary" />
                    Persönliche Informationen
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="display_name">Anzeigename</Label>
                    <Input
                      id="display_name"
                      placeholder="Max Mustermann"
                      value={formData.display_name}
                      onChange={(e) => handleInputChange("display_name", e.target.value)}
                    />
                    <p className="text-sm text-muted-foreground mt-1">
                      Dieser Name wird in der Anwendung angezeigt
                    </p>
                  </div>
                  
                  <div>
                    <Label htmlFor="email">E-Mail-Adresse</Label>
                    <Input
                      id="email"
                      type="email"
                      value={user?.email || ""}
                      disabled
                      className="bg-muted"
                    />
                    <p className="text-sm text-muted-foreground mt-1">
                      Die E-Mail-Adresse kann nicht geändert werden
                    </p>
                  </div>
                  
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="office_phone">Büronummer</Label>
                      <Input id="office_phone" type="tel" autoComplete="tel-national" placeholder="0711 2063-0" value={formData.office_phone} onChange={(e) => handleInputChange("office_phone", e.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="mobile_phone">Mobilnummer</Label>
                      <Input id="mobile_phone" type="tel" autoComplete="tel" placeholder="0170 1234567" value={formData.mobile_phone} onChange={(e) => handleInputChange("mobile_phone", e.target.value)} />
                    </div>
                    <p className="text-sm text-muted-foreground sm:col-span-2">Beide Nummern sieht dein Büro unter „Team“.</p>
                  </div>

                  <div>
                    <Label htmlFor="bio">Über mich</Label>
                    <Textarea
                      id="bio"
                      placeholder="Erzählen Sie etwas über sich..."
                      rows={4}
                      value={formData.bio}
                      onChange={(e) => handleInputChange("bio", e.target.value)}
                    />
                    <p className="text-sm text-muted-foreground mt-1">
                    Eine kurze Beschreibung über Sie
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Actions */}
              <Card className="bg-card shadow-card border-border">
                <CardContent className="pt-6">
                  <div className="space-y-3">
                    <Button 
                      type="submit" 
                      className="w-full gap-2"
                      disabled={isSubmitting}
                    >
                      <Save className="h-4 w-4" />
                      {isSubmitting ? "Wird gespeichert..." : "Profil speichern"}
                    </Button>
                    
                    <Button 
                      type="button"
                      variant="outline" 
                      className="w-full"
                      onClick={() => navigate("/")}
                    >
                      Abbrechen
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Hinweise */}
              <Card className="bg-card shadow-card border-border">
                <CardHeader>
                  <CardTitle className="text-sm">Hinweise</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  <ul className="space-y-2">
                    <li>• Ihr Anzeigename ist für andere Benutzer sichtbar</li>
                    <li>• Das Profilbild sollte eine öffentlich zugängliche URL sein</li>
                    <li>• Ihre E-Mail-Adresse bleibt privat</li>
                  </ul>
                </CardContent>
              </Card>

              {/* Aktive Sitzungen */}
            </div>
          </div>
        </form>
      </div>
      
      {/* Image Cropper Dialog */}
      {imageToEdit && (
        <ImageCropper
          imageSrc={imageToEdit}
          open={cropperOpen}
          onCropComplete={handleCropComplete}
          onCancel={handleCropCancel}
        />
      )}
    </div>
  );
}

export default EditProfile;