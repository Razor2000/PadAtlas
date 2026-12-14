; The Windows installer for PadAtlas, built with Inno Setup 6 (https://jrsoftware.org/isinfo.php).
;
;   ISCC /DAppVersion=0.2.0 packaging\installer\PadAtlas.iss
;
; It packs the "publish" folder at the top of the repository (dotnet publish src/PadAtlas.App -o publish)
; and writes PadAtlas-setup.exe there too. The Build workflow does both.
;
; It installs for the current user, without asking for administrator rights, unless started with
; /ALLUSERS. Settings and logs are in %AppData%\PadAtlas and are left alone by an
; uninstall, so installing again finds them.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
; Never change AppId: it is how a later version finds the one already installed
AppId={{C12855B0-2030-4C41-BC1E-DB281CF7E9DA}
AppName=PadAtlas
AppVersion={#AppVersion}
AppVerName=PadAtlas {#AppVersion}
AppPublisher=PadAtlas contributors
AppPublisherURL=https://github.com/Razor2000/PadAtlas
AppSupportURL=https://github.com/Razor2000/PadAtlas/issues
AppUpdatesURL=https://github.com/Razor2000/PadAtlas/releases
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\PadAtlas
DefaultGroupName=PadAtlas
DisableProgramGroupPage=yes
LicenseFile=LICENSE
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
SourceDir=..\..
OutputDir=.
OutputBaseFilename=PadAtlas-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\PadAtlas.exe
UninstallDisplayName=PadAtlas
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; The debugging symbols and the libraries' documentation are not needed to run the app
Source: "publish\*"; DestDir: "{app}"; Excludes: "*.pdb,*.xml"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\PadAtlas"; Filename: "{app}\PadAtlas.exe"
Name: "{autodesktop}\PadAtlas"; Filename: "{app}\PadAtlas.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\PadAtlas.exe"; Description: "{cm:LaunchProgram,PadAtlas}"; Flags: nowait postinstall skipifsilent

[Code]
// PadAtlas needs the .NET 10 Desktop Runtime. It is not packed in, to keep the download small, so
// say so before installing if it isn't there. winget installs it as a dependency; this is for a
// plain download. A silent install is not stopped.
function HasDesktopRuntime(): Boolean;
var
  Found: TFindRec;
  Folder: String;
begin
  Result := False;
  Folder := ExpandConstant('{commonpf64}\dotnet\shared\Microsoft.WindowsDesktop.App\');
  if FindFirst(Folder + '10.*', Found) then
  begin
    Result := True;
    FindClose(Found);
  end;
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  if not HasDesktopRuntime() then
    Result := SuppressibleMsgBox(
      'PadAtlas needs the .NET 10 Desktop Runtime, which was not found on this computer.' + #13#10#13#10 +
      'You can install PadAtlas now and add the runtime afterwards: Windows offers the download the first time PadAtlas is started.' + #13#10#13#10 +
      'Carry on with the installation?', mbConfirmation, MB_YESNO, IDYES) = IDYES;
end;
