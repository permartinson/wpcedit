<template>
  <div class="scroll-area">
    <div class="main-container">
    <div v-if="romIsLoaded" class="navigation">
        <FeatureButton icon="fullframe" to="/wpcedit/fullframe">Full frame graphics</FeatureButton>
        <FeatureButton icon="sprites" to="/wpcedit/sprites">Sprites and fonts</FeatureButton>
        <FeatureButton icon="strings" to="/wpcedit/strings">Strings</FeatureButton>
        <FeatureButton icon="highscores" to="/wpcedit/highscores">Highscores</FeatureButton>
        <FeatureButton icon="adjustments" to="/wpcedit/adjustments">Game adjustments</FeatureButton>
        <FeatureButton icon="checksum" to="/wpcedit/checksum">Checksum and metadata</FeatureButton>
        <FeatureButton icon="settings" to="/wpcedit/settings">Settings</FeatureButton>
    </div>

    <FileDrop v-if="!romIsLoaded" label="Drop a WPC Pinball game ROM file or a zip file here" inputLabel="Choose WPC Pinball game ROM files or zip files" @chosen="openFiles"></FileDrop>
  </div>

    <AlertDialog :show="showError" title="Error" @cancel="okClicked">
      <p class="body-sm">{{ errorMessage }}</p>
      <div class="alert-footer">
        <StandardButton type="primary" @click="okClicked" class="alert-ok-btn" data-autofocus>OK</StandardButton>
      </div>
    </AlertDialog>
    <ChooseGameDialog :games="gamesToChoose" @choose="gameChosen" @close="gamesToChoose = []"></ChooseGameDialog>
    <DisclaimerModal :show="showDisclaimer" @agree="agreeClicked" @disagree="disagreeClicked"></DisclaimerModal>

  </div>
</template>
  
<script>
    import FileDrop from '../components/ui/FileDrop.vue';
    import FeatureButton from '../components/ui/buttons/FeatureButton.vue';
    import DisclaimerModal from '../components/ui/modals/DisclaimerModal.vue';
    import ChooseGameDialog from '../components/ui/modals/ChooseGameDialog.vue';
    import AlertDialog from '../components/ui/modals/AlertDialog.vue';
    import StandardButton from '../components/ui/buttons/StandardButton.vue';
    import { DISCLAIMER_VERSION } from "../disclaimer.js";
    import { fileNameOf, findGames, readRomFiles } from "../helpers/romFiles.js";
    import store from "../stores/store.js";
    import { useMainStore } from '../stores/mainStore.js';
    import { storeToRefs } from 'pinia';

    const MainStore = useMainStore(store);

    export default {
      name: 'HomeView',
      components: {
        FileDrop,
        FeatureButton,
        DisclaimerModal,
        ChooseGameDialog,
        AlertDialog,
        StandardButton
      },
      props: {
      },
      data() {
          return {
            showDisclaimer: false,
            // The games to choose from, when the files have more than one
            gamesToChoose: [],
            showError: false,
            errorMessage: ''
          }
      },
      setup() {
        const { romIsLoaded, agreedDisclaimer } = storeToRefs(MainStore);
        return {
          romIsLoaded,
          agreedDisclaimer
        }
      },
      beforeRouteEnter() {
        if(!MainStore.romIsLoaded) {
          MainStore.setViewTitle("Load ROM");
        } else {
          MainStore.setViewTitle("Home");
        }
        MainStore.isAtHomeView = true;
      },
      updated() {
        if(!MainStore.romIsLoaded) {
          MainStore.setViewTitle("Load ROM");
        } else {
          MainStore.setViewTitle("Home");
        }
      },
      methods: {
        agreeClicked() {
          this.agreedDisclaimer = DISCLAIMER_VERSION;
          this.showDisclaimer = false;
        },
        disagreeClicked() {
          MainStore.unloadRom();
          this.showDisclaimer = false;
        },
        okClicked() {
          this.showError = false;
        },
        showErrorMessage(message) {
          this.errorMessage = message;
          this.showError = true;
        },
        // Opens the game ROM in the files, which can be ROM files and zip files
        async openFiles(files) {
          let result;
          try {
            result = await readRomFiles(files);
          } catch(error) {
            result = { error: `The files could not be read: ${error.message}` };
          }
          if(!result.error) {
            result = findGames(result.roms);
          }
          if(result.error) {
            this.showErrorMessage(result.error);
          } else if(result.games.length > 1) {
            this.gamesToChoose = result.games;
          } else {
            this.loadRom(result.games[0]);
          }
        },
        gameChosen(game) {
          this.gamesToChoose = [];
          this.loadRom(game);
        },
        loadRom({ path, bytes }) {
          const result = MainStore.loadRom(bytes, fileNameOf(path));
          if(result.error) {
            this.showErrorMessage(result.msg);
            MainStore.unloadRom();
          } else if(this.agreedDisclaimer !== DISCLAIMER_VERSION) {
            // If the user doesn't agree, the ROM is unloaded again
            this.showDisclaimer = true;
          }
        },
      }
    }
  
  </script>
  
  <style scoped>
  .navigation {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: center;
    /* Four buttons in a row at most */
    max-width: 72rem;
    margin: var(--space-xl) auto 0;
  }
  .navigation a {
    text-decoration: none;
  }
  .alert-ok-btn {
    width: 12rem;
    margin: 0 auto;
  }
  </style>