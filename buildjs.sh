#!/bin/bash
# build.sh — Concatenate JS files into app/signboard.js

# Concatenate in the required order
cat \
  shared/appSettingsSchema.js \
  shared/localDate.js \
  app/utilities/santizeFileName.js \
  app/utilities/timestampListItem.js \
  app/utilities/dueDateStatus.js \
  app/utilities/taskList.js \
  app/utilities/dueNotifications.js \
  app/utilities/accessibility.js \
  app/utilities/cardDragTilt.js \
  app/utilities/cardTimestamps.js \
  app/utilities/featherIcons.js \
  app/utilities/linkedObjects.js \
  app/appSettings.js \
  app/board/boardLabels.js \
  app/board/boardPan.js \
  app/board/boardSearch.js \
  app/board/boardSnapshot.js \
  app/board/boardViews.js \
  app/board/tableView.js \
  app/board/plannerView.js \
  app/board/archiveBrowser.js \
  app/cards/createCardElement.js \
  app/cards/processAddNewCard.js \
  app/lists/listActionsPopover.js \
  app/lists/createListElement.js \
  app/cards/processAddNewList.js \
  app/listeners/window.js \
  app/modals/closeAllModals.js \
  app/modals/toggleAddListModal.js \
  app/modals/toggleAddCardModal.js \
  app/modals/toggleAddCardToListModal.js \
  app/modals/toggleEditCardModal.js \
  app/ui/theme.js \
  app/ui/colorSchemePicker.js \
  app/ui/tooltips.js \
  app/board/boardTabs.js \
  app/board/boardSwitcher.js \
  app/board/renderBoard.js \
  app/board/openBoard.js \
  app/init.js \
  > app/signboard.js

echo "✅ Built app/signboard.js"
