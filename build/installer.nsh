; The speech model is a separate file next to the installer: copy it in if it is there.
!macro customInstall
  IfFileExists "$EXEDIR\ggml-*.bin" 0 noModel
    CreateDirectory "$APPDATA\Drag\Models"
    DetailPrint "Copying the speech model..."
    CopyFiles /SILENT "$EXEDIR\ggml-*.bin" "$APPDATA\Drag\Models"
  noModel:
!macroend
