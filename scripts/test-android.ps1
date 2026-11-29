param(
    [string]$Serial = '127.0.0.1:16416',
    [switch]$SkipBuild,
    [string]$OutputDirectory = 'artifacts/android-tests',
    [string[]]$SelectedCases = @(),
    [string[]]$ExcludedCases = @(),
    [string]$ExportRootLabel = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    $env:JAVA_HOME = (Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools\java') -Directory | Select-Object -First 1).FullName
    $env:ANDROID_HOME = Join-Path $projectRoot '.tools\android-sdk'
    $env:GRADLE_USER_HOME = Join-Path $projectRoot '.tools\gradle-cache'
    $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
    $artifactDirectory = Join-Path $projectRoot $OutputDirectory
    New-Item -ItemType Directory -Force -Path $artifactDirectory | Out-Null
    if (!$SkipBuild) {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Web build failed' }
        & npx.cmd cap sync android
        if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed' }
        & '.\android\gradlew.bat' -p android :app:assembleDebug :app:assembleDebugAndroidTest -PuiTestBuild --no-daemon --console=plain
        if ($LASTEXITCODE -ne 0) { throw 'Instrumentation build failed' }
    }
    if ($Serial.Contains(':')) { & $adb connect $Serial }
    $testApkIdentity = & (Join-Path $env:ANDROID_HOME 'build-tools\36.0.0\aapt.exe') dump badging 'android\app\build\outputs\apk\debug\app-debug.apk'
    if (!(($testApkIdentity -join "`n") -match "package: name='app\.daylist\.personal\.uitest'")) { throw 'Build the isolated test application with -PuiTestBuild first' }
    & $adb -s $Serial get-state
    if ($LASTEXITCODE -ne 0) { throw 'Android device is not connected' }
    & $adb -s $Serial install -r 'android\app\build\outputs\apk\debug\app-debug.apk'
    if ($LASTEXITCODE -ne 0) { throw 'Test application install failed' }
    & $adb -s $Serial install -r 'android\app\build\outputs\apk\androidTest\debug\app-debug-androidTest.apk'
    if ($LASTEXITCODE -ne 0) { throw 'Test runner install failed' }
    # This suite verifies actual delivery; establish permissions only for the isolated test package.
    & $adb -s $Serial shell pm grant app.daylist.personal.uitest android.permission.POST_NOTIFICATIONS
    if ($LASTEXITCODE -ne 0) { throw 'Test notification permission setup failed' }
    & $adb -s $Serial shell appops set app.daylist.personal.uitest SCHEDULE_EXACT_ALARM allow
    if ($LASTEXITCODE -ne 0) { throw 'Test exact alarm permission setup failed' }
    $class = 'app.daylist.personal.AppFlowTest'
    $runner = 'app.daylist.personal.uitest.test/androidx.test.runner.AndroidJUnitRunner'
    $cases = @('taskCreateEditCompleteDeleteAndUndo', 'ledgerAmountsTotalsEditAndUndo', 'scheduleInvalidRangeConflictAndCrossDay', 'assistantSettingsAndNoKeyGuard', 'billingBalanceAndCustomPicker', 'categoryEditingAndFilters', 'assistantToolsAndRollbackWithMockService', 'nativeBackupExport', 'nightModeAndSystemAppearance', 'ledgerPeriodsAndEmptyCategories', 'tutoringAssistantLifecycleAndIncomePeriods', 'tutoringAssistantRollbackCorrectionAndUndo', 'tutoringMilestoneBackupRestoreAndRestartFixture', 'verifyTutoringPersistenceAfterRestart', 'tutoringManualConflictAndNativeBack', 'tutoringNativeTouchAndKeyboard', 'modulesNavigationPersistenceAndNoDataLoss', 'encryptedKeyNativeRoundtripAndRemoval', 'automaticRecoveryAndRepeatTaskUndo', 'historyArchiveRestoreAndClearConfirmation', 'repeatedCalendarBatchAndUndo', 'disabledModuleAgentCallRollsBackOnAndroid', 'reminderScheduleDisableAndActualDelivery', 'unsavedRecordSurvivesEveryDismissPath', 'tutoringChoicesAndPaymentDraftAreProtected', 'editingMonthlyOccurrenceKeepsMonthEndAnchor', 'exampleModeCannotChangeRealReminders', 'failedInstructionCanBeEditedWithoutResending', 'createPersistenceFixture', 'verifyPersistenceAfterProcessRestart','markdownChatHistoryAndOriginalAreConsistent','aboutContactCanBeCopiedWithoutChangingSettings','failureOutputAndFollowupContextSurvive','conversationsKeepMultipleTurnsAndResumeAfterRestart','taskCompletionAndDeletionRequireOnlyDeletionConfirmation','weeklyBackupsRotateReadAndExcludeSecrets')
    $extended = @('modulesNavigationPersistenceAndNoDataLoss','encryptedKeyNativeRoundtripAndRemoval','automaticRecoveryAndRepeatTaskUndo','historyArchiveRestoreAndClearConfirmation','repeatedCalendarBatchAndUndo','disabledModuleAgentCallRollsBackOnAndroid','reminderScheduleDisableAndActualDelivery')
    $polish = @('unsavedRecordSurvivesEveryDismissPath','tutoringChoicesAndPaymentDraftAreProtected','editingMonthlyOccurrenceKeepsMonthEndAnchor','exampleModeCannotChangeRealReminders','failedInstructionCanBeEditedWithoutResending')
    $reading = @('markdownChatHistoryAndOriginalAreConsistent','aboutContactCanBeCopiedWithoutChangingSettings')
    $assistant = @('failureOutputAndFollowupContextSurvive','conversationsKeepMultipleTurnsAndResumeAfterRestart','taskCompletionAndDeletionRequireOnlyDeletionConfirmation','weeklyBackupsRotateReadAndExcludeSecrets')
    $issues = @('unsupportedPairSurvivesChatDeletionAndExportsWithTester','manualAndNetworkReportsKeepCorrectPairAndDoNotDuplicate','feedbackWriteFailureDoesNotUndoSuccessfulBusinessCommit')
    $deletion = @('firstRequestRepairsTextAndConsecutiveCardsStaySafe','repeatedTextAndOfflineFailureKeepRecordsAndAllowFollowup','clarificationDoesNotMakeCardAndChangedRecordCannotBeDeleted')
    $operations = @('undoEarlierCreationKeepsLaterTaskAndSurvivesRestart','restoreEarlierDeletionKeepsLaterTask','conflictingLaterEditRefusesUndoWithoutChangingAnything','twoAssistantActionsCanUndoOneAndContinueConversation')
    $maintenance045 = @('distributionsFilterAndClipWithEmptyPeriodAndThemes','tutoringDistributionsOnlyCountMinutesAndReceivedIncome','sourceMergePreservesLinksAndHistoricalLessonEditPreservesUnknownTime','feedbackSaveAndCloseFailureKeepsDraftAndRetryPersists','falseCreatedReplyHasNoWriteAndIsRecordedAfterBoundedRepair','illustratedGuideIsReadableAndLeavesSettingsAndDataUnchanged')
    $assistantTools = @('chatOnlyHasNoToolsAndRestoresSessionChoice','switchingOffCancelsPendingDeletionAndUnexpectedToolsCannotWrite','assistantUndoLivesInChatAndSurvivesClosing','draftPreviewEditsAndCommitDoNotDuplicate','visualReviewIsLocalAndProducesPngWithoutApiCall','templateSaveAndUseOnlyFillsComposer')
    $phoneIntegration = @('calendarCardRangeIncludesCrossDayButExcludesEnded','calendarCardPersistsUpdatesHidesAndDisables','calendarCardClickOpensCorrectDay','deliveredReminderSurvivesUnrelatedSync','nativePhoneIntentsHaveExactWhitelistedFields','assistantPhoneCardRequiresTapAndKeepsAttemptState')
    $assistantEdges = @('templateAndDraftEditsSurviveCloseAndNativeBack','chatModeFailureRetainsModeAndTemplatesPersist')
    $native046 = @('actualPngPickerSaveReadbackAndCancel','actualLargeTextAndJsonExportsKeepBytes','missingPhoneAppsExplainAndRecordFailure','systemCalendarCardDrawerAndAutomaticEndRefresh','calendarDrawerClickPreservesEditing','exportCancellationPreservesDataAndRemovesTemporaryPayload')
    $taskCards = @('taskCardDatesPrioritiesAndMidnight','taskCardCoexistsHidesAndUpdatesWithoutLosingCalendar','taskCardValidationIsAtomicAndLegacySyncKeepsTasks','taskCardUiCompletionRescheduleAndModuleSwitch','taskCardClickPreservesDraftAndLaunchIdentity')
    $attachments = @('attachmentImagePreviewSendAndHistoryRetainContent','attachmentLocalFailuresKeepComposerAndDoNotCallApi','attachmentPdfAndWordBecomeReviewableDraftWithoutWriting','scannedPdfRendersPreviewOffline')
    $native050 = @('actualBackgroundAndAttachmentPickersRetainPrivateFiles','focusReviewPngNativeExportAndAllAudioDecode','allPackagedFocusAudioDecode')
    $calendarWeeks = @('twoWeeksStayVisibleWhilePlanningNextWeek')
    $wellness = @('workoutLibraryRecordEditStatisticsAndUndo','focusPauseResumeTemplatesCategoriesAndStatistics','immersiveOptInBackgroundAndNativeBackKeepTimer','nativeFocusCountdownActuallyEndsSilentWithoutVibration','scheduledAndCancelledAlarmsNeverLeaveStaleCard','backgroundMusicStartsAndStopsOnPause','selectiveReviewOnlyIncludesFocusAndKeepsSavedScope')
    $refinement = @('quietTaskActionsConfirmBeforeDeleteAndUndoInHistory','personalExerciseCatalogCustomEditRemovalDoesNotCreateWorkout','immersiveChangesMusicBackgroundAndPreservesTimer','allThreeMusicFilesAreFullLengthRecordings')
    $redesign = @('moduleSwitchCancelsWaitingTurnAndLateReplyCannotWrite','largeTextScreensAndUnsavedFormStayUsable','assistantCommitMergesUnrelatedManualWrite','assistantQueryConflictKeepsManualEditAndExplains','assistantWaitAllowsManualTaskAndStopKeepsIt','priorityOnlyDraftHasProtectionAndRevertingItIsClean','todayTabOverflowAndLayeredBack','recordFormHasNoNativeSelectAndKeepsPriorityCategoryAndLink','stoppingAssistantSavesNothingAndIsNotCollectedAsIssue','focusBarControlsTimerAndImmersiveBackClosesPanelFirst','legacyChatArchiveMigratesOnLaunchAndStaysResumable')
    $completion070 = @('assistantCompletionWaitsForDurableReplyBeforeRestart','immersiveSurvivesBackgroundPickerRotationAndTheme','immersiveCornerCutoutHasFullBackgroundAndSafeExit','immersiveHidesSystemBarsAndKeepsScreenAwakeOnlyWhileRunning','todayNowCardPrefersUpcomingEventThenOverdueTasks','fitnessChipsFilterAndListsAreGrouped')
    $cases += $completion070 + $refinement + $redesign + $native050 + $wellness + $attachments + $calendarWeeks + $taskCards + $assistantEdges + $issues + $deletion + $operations + $maintenance045 + $assistantTools + $phoneIntegration + $native046
    $rhythm090 = @('anchorsColdStartFrequencyAndThemes','financeLedgerUndoBudgetAndSafeResets','weeklyTemplatesEditCompletionAndNativeBackDraft','careCustomItemsAndNativeMeditationDeadline','diarySnapshotSearchRestartAndWeeklyBackup','diarySummaryStreamingStopAndClearAreDurable','diaryAndRhythmBackupRestore')
    $cases += $rhythm090
    $uiPolish = @('allModulesThemesAndHomeTilesRemainUsable','centeredTabsAndRelocatedActionsAcceptNativeTouches','largerTextNewPagesAndNestedDraftRemainReachable')
    $cases += $uiPolish
    $diary100 = @('diaryAndIdeaDraftsStaySeparateThroughComposeAndRestart', 'existingIdeaKeepsLiveTurnsContextAndAccurateBilling', 'newDialogDraftBackStopAndFailedSaveRemainRecoverable', 'studioImportRulesMemoryValidationAndDraftGuards', 'navigationPinsAndSettingsGroupsPersistWithoutDataLoss', 'rhythmActionsPrefillFocusAndMeditation', 'characterCardFileExportAndDiary2BackupRoundTrip', 'newPagesLargeTextDarkThemeNativeTouchesStayUsable')
    $cases += $diary100
    $diary110 = @('longFragmentsAndDiaryPersistWithNewLimits','reasoningStagesBillingAndExpandedPersonas','removedSavingsCardAndNativeLongTextLayout')
    $batch110 = @('bulkCategoriesCommitUndoAndRestart','bulkFailureDoesNotCommitPartialChanges')
    $cases += $diary110 + $batch110
    if ($SelectedCases.Count) {
        foreach ($selected in $SelectedCases) { if ($selected -notin $cases) { throw "Unknown Android test: $selected" } }
        $cases = $SelectedCases
    }
    foreach ($excluded in $ExcludedCases) { if ($excluded -notin $cases) { throw "Unknown excluded Android test: $excluded" } }
    $cases = @($cases | Where-Object { $_ -notin $ExcludedCases })
    $failures = @()
    foreach ($case in $cases) {
        $class = if ($case -in $redesign) {'app.daylist.personal.RedesignFlowTest'} elseif ($case -in $refinement) {'app.daylist.personal.RefinementFlowTest'} elseif ($case -in $native050) {'app.daylist.personal.Native050AcceptanceTest'} elseif ($case -in $wellness) {'app.daylist.personal.WellnessFlowTest'} elseif ($case -in $attachments) {'app.daylist.personal.AttachmentsFlowTest'} elseif ($case -in $calendarWeeks) {'app.daylist.personal.CalendarWeeksFlowTest'} elseif ($case -in $taskCards) {'app.daylist.personal.TaskCardsFlowTest'} elseif ($case -in $native046) {'app.daylist.personal.Native046AcceptanceTest'} elseif ($case -in $assistantEdges) {'app.daylist.personal.AssistantEdgeFlowTest'} elseif ($case -in $phoneIntegration) {'app.daylist.personal.PhoneIntegrationFlowTest'} elseif ($case -in $assistantTools) {'app.daylist.personal.AssistantToolsFlowTest'} elseif ($case -in $maintenance045) {'app.daylist.personal.Maintenance045FlowTest'} elseif ($case -in $operations) {'app.daylist.personal.OperationHistoryFlowTest'} elseif ($case -in $deletion) {'app.daylist.personal.DeletionFlowTest'} elseif ($case -in $issues) {'app.daylist.personal.IssueReportsFlowTest'} elseif ($case -in $reading) {'app.daylist.personal.ReadingFlowTest'} elseif ($case -in $assistant) {'app.daylist.personal.AssistantFlowTest'} elseif ($case -in $polish) {'app.daylist.personal.PolishFlowTest'} elseif ($case -in $extended) {'app.daylist.personal.UnifiedFlowTest'} else {'app.daylist.personal.AppFlowTest'}
        if ($case -in $completion070) { $class = 'app.daylist.personal.Completion070FlowTest' }
        if ($case -in $rhythm090) { $class = 'app.daylist.personal.Rhythm090FlowTest' }
        if ($case -in $diary100) { $class = 'app.daylist.personal.Diary100AcceptanceTest' }
        if ($case -in $diary110) { $class = 'app.daylist.personal.Diary110AcceptanceTest' }
        if ($case -in $batch110) { $class = 'app.daylist.personal.Batch110AcceptanceTest' }
        if ($case -in $uiPolish) { $class = 'app.daylist.personal.UiPolishAcceptanceTest' }
        $arguments = @('-s', $Serial, 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', "$class#$case")
        if($ExportRootLabel) { $arguments += @('-e', 'exportRootLabel', ("'" + $ExportRootLabel.Replace("'", "'\''") + "'")) }
        if ($case -in @('verifyPersistenceAfterProcessRestart','verifyTutoringPersistenceAfterRestart')) {
            & $adb -s $Serial shell am force-stop app.daylist.personal.uitest
            $arguments += @('-e', 'persistence', 'verify')
        }
        $arguments += $runner
        $output = & $adb @arguments 2>&1 | Out-String
        $output | Set-Content -LiteralPath (Join-Path $artifactDirectory "$case.txt") -Encoding utf8
        if ($LASTEXITCODE -ne 0 -or $output -notmatch 'OK \(1 test\)') {
            $failures += $case
            Write-Output "FAIL: $case"
            Write-Output $output
        } else { Write-Output "PASS: $case" }
    }
    $screenshotDirectory = Join-Path $artifactDirectory 'screenshots'
    New-Item -ItemType Directory -Force -Path $screenshotDirectory | Out-Null
    & $adb -s $Serial pull /sdcard/Android/data/app.daylist.personal.uitest/files/. $screenshotDirectory
    $appCrashes = & $adb -s $Serial logcat -d -b crash | Select-String -Pattern 'Process: app\.daylist\.personal' -Context 1,20
    if ($appCrashes) { $appCrashes | Out-String | Set-Content -LiteralPath (Join-Path $artifactDirectory 'crash-log.txt') -Encoding utf8 }
    else { 'No crash record for the daylist application.' | Set-Content -LiteralPath (Join-Path $artifactDirectory 'crash-log.txt') -Encoding utf8 }
    if ($failures.Count) { throw "Android tests failed: $($failures -join ', ')" }
    Write-Output "All $($cases.Count) Android tests passed. Artifacts: $artifactDirectory"
} finally { Pop-Location }
