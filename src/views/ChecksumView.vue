<template>
    <div class="scroll-area">
        <div class="main-container">
            <div class="content-wrapper">
                <div class="info-container">
                    <p v-if="checksumIsValid && fixupBytes!='00FF'" class="label-md text-accent status-msg"><LargeIcon type="check"></LargeIcon> The checksum in this ROM is valid</p>
                    <p v-if="!checksumIsValid && fixupBytes!='00FF'" class="label-md text-accent status-msg" ref="invalid"><LargeIcon type="warning"></LargeIcon> The checksum in this ROM is invalid</p>
                    <p v-if="fixupBytes=='00FF'" class="label-md text-accent status-msg" ref="invalid"><LargeIcon type="info"></LargeIcon> The checksum has been disabled in this ROM</p>
                    <p v-if="checksumChoice" class="body-sm choice-msg">These are the values the ROM gets when you save it. The ROM you are editing is not changed until then.</p>
                    <div class="info-row">
                        <div class="info-col">
                            <p class="label-sm">Current checksum</p>
                            <p class="label-md">{{ storedChecksum }}</p>
                        </div>
                        <div class="info-col">
                            <p class="label-sm">Fixup bytes</p>
                            <p class="label-md">{{ fixupBytes }}</p>
                        </div>
                    </div>
                    <div class="info-row">
                        <div class="info-col">
                            <p class="label-sm">Calculated checksum</p>
                            <p class="label-md">{{ calculatedChecksum }}</p>
                        </div>
                    </div>
                </div>
                <p class="headline">Calculate and update checksum</p>
                <p class="body-sm">Use this tool to calculate and set new valid checksum and fixup bytes of a modified WPC ROM. The checksum is calculated from a sum of all the bytes in the ROM and consists of two bytes. The last byte follows the version of the game, which you change under Metadata below. The fixup bytes can be any value that makes the checksum match.</p>
                <StandardButton size="large" type="primary" @click="updateChecksum()">Update checksum</StandardButton>
                <p class="label-md text-accent feedback-msg" role="status" :class="checksumFeedbackClass" ref="checksumFeedback">{{ checksumFeedbackMsg }}</p>
                <hr/>
                <p class="headline">Disable checksum</p>
                <p class="body-sm">The checksum may be temporarily disabled while debugging ROM. This is done by setting the fixup bytes to 0xFF00. This will also remove other startup tests. Once the modified ROM is ready, you should always insert a correct checksum using the tool above so that the game will alert you about any errors.</p>
                <StandardButton size="large" type="primary" @click="disableChecksum()">Disable checksum</StandardButton>
                <p class="label-md text-accent feedback-msg" role="status" :class="disableFeedbackClass" ref="disableFeedback">{{ disableFeedbackMsg }}</p>
                <section v-if="game" class="metadata" aria-labelledby="metadata-heading">
                    <hr/>
                    <h2 id="metadata-heading" class="headline">Metadata</h2>
                    <p class="body-sm">The name, number and version that the game shows in its service menu.</p>
                    <dl class="metadata-list">
                        <div v-for="item in metadata" :key="item.name">
                            <dt class="label-sm">{{ item.name }}</dt>
                            <dd class="label-md">{{ item.value ?? 'Not found in this ROM' }}</dd>
                        </div>
                    </dl>
                    <p v-if="game.versionStyle == 'number'" class="body-sm">The game shows letters before the version, such as L-{{ game.version }}.</p>
                    <template v-if="game.name !== null || game.version !== null">
                        <StandardButton size="small" @click="editing = true">Edit name and version</StandardButton>
                        <ChangeControls @done="metadataMsg = $event"></ChangeControls>
                        <p class="label-md metadata-msg" role="status">{{ metadataMsg }}</p>
                        <EditMetadataDialog :show="editing" :game="game" @close="editing = false" @saved="metadataMsg = 'The name and version are changed.'"></EditMetadataDialog>
                    </template>
                </section>
            </div>
        </div>
    </div>
</template>

<script>
    import StandardButton from '../components/ui/buttons/StandardButton.vue'
    import ChangeControls from '../components/ui/edits/ChangeControls.vue'
    import EditMetadataDialog from '../components/ui/modals/EditMetadataDialog.vue'
    import LargeIcon from '../components/icons/LargeIcon.vue'
    import store from "../stores/store.js";
    import { useMainStore } from '../stores/mainStore.js';
    import { storeToRefs } from 'pinia';

    const MainStore = useMainStore(store);

    export default {
      name: 'ChecksumView',
      components: {
        StandardButton,
        ChangeControls,
        EditMetadataDialog,
        LargeIcon
      },
      props: {
      },
      data() {
          return {
            checksumFeedbackClass: 'hidden',
            disableFeedbackClass: 'hidden',
            checksumFeedbackMsg: '',
            disableFeedbackMsg: '',
            // Whether the window for the name and version is open
            editing: false,
            metadataMsg: ''
          }
      },
      setup() {
        const { romIsLoaded, romIsAltered, storedChecksum, calculatedChecksum, fixupBytes, checksumIsValid, checksumChoice, game } = storeToRefs(MainStore);
        return {
            romIsLoaded, romIsAltered, storedChecksum, calculatedChecksum, fixupBytes, checksumIsValid, checksumChoice, game
        }
      },
      computed: {
        metadata() {
          return [
            { name: 'Name', value: this.game.name },
            { name: 'Number', value: this.game.number },
            { name: 'Version', value: this.game.version }
          ];
        }
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Checksum and metadata");
        MainStore.isAtHomeView = false;
      },
      methods: {
        updateChecksum() {
            this.checksumFeedbackClass = 'hidden';
            this.disableFeedbackClass = 'hidden';
            setTimeout(() => { // we could do this instantly but the delay creates a sense of something processing
                const result = MainStore.updateChecksum();
                if(result == 1) {
                    this.checksumFeedbackMsg = 'The checksum will be updated when you save the ROM.';
                } else if (result == 0) {
                    this.checksumFeedbackMsg = 'The checksum is already right, no need to update.';
                } else {
                    this.checksumFeedbackMsg = 'Was not able to figure out a new checksum :(';
                }
                this.checksumFeedbackClass = 'show';
            }, 500);
        },
        disableChecksum() {
            this.checksumFeedbackClass = 'hidden';
            this.disableFeedbackClass = 'hidden';
            setTimeout(() => { // we could do this instantly but the delay creates a sense of something processing
                if (MainStore.disableChecksum() == 1) {
                    this.disableFeedbackMsg = 'The checksum will be disabled when you save the ROM.';
                } else {
                    this.disableFeedbackMsg = 'An error occured while trying to disable.';
                }
                this.disableFeedbackClass = 'show';
            }, 500);
        }
      }
    }
  </script>

<style scoped>
.info-container {
    padding: var(--space-md);
    width: calc(100% - 2*var(--space-md));
    max-width: 49rem;
    border: 1px solid var(--grey7);
    border-radius: var(--radius-md);
    margin-bottom: var(--space-lg);
}
.info-row {
    display: flex;
    flex-direction: row;
    margin-top: var(--space-md);
}
.info-col {
    width: 50%;
}
.choice-msg {
    margin-top: var(--space-sm);
    color: var(--grey8);
}
.status-msg {
    display: flex;
    align-items: center;
}
.status-msg .icon {
    margin-right: var(--space-sm);
    background-color: var(--accent);
}
.metadata {
    padding-bottom: var(--space-lg);
}
.metadata-list {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: var(--space-md) var(--space-xl);
    margin: 0 0 var(--space-md);
}
.metadata-list dd {
    white-space: pre-wrap;
}
.metadata-msg {
    min-height: var(--text-leading-sm);
}
.feedback-msg {
    margin-top: var(--space-sm);
    opacity: 1;
    transition: opacity 1s;
}
.feedback-msg.hidden {
    opacity: 0;
    transition: opacity 0.2s;
}
</style>