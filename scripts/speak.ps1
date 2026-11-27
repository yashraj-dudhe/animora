# Offline TTS fallback using the Windows speech engine.
# Usage: powershell -File scripts/speak.ps1 -Text "..." -Out "C:\path\out.wav"
param(
    [Parameter(Mandatory = $true)][string]$Text,
    [Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.Rate = 0
    $synth.Volume = 100
    $synth.SetOutputToWaveFile($Out)
    $synth.Speak($Text)
    $synth.Dispose()
    Write-Output "OK $Out"
}
catch {
    Write-Error "speak failed: $($_.Exception.Message)"
    exit 1
}
