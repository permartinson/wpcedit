<template>
    <BaseModal :show="show" labelledBy="sprite-window-title" @close="$emit('close')" @step="step">
        <ModalHeader
            :stepBtns="true"
            :closeBtn="true"
            :title="title"
            titleId="sprite-window-title"
            itemName="sprite"
            @next="goNext()"
            @prev="goPrev()"
            @next2="goN2()"
            @prev2="goP2()"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body">
            <MainDmd :image0="image0()" :image1="image1()" :index="planeIndices.current" ref="main" :label="mainDescription()"></MainDmd>
            <p class="label-sm image-info">{{ infoText() }}</p>
            <div class="sub-dmds">
                <div>
                    <SubDmd
                        class="plane plane0"
                        :title="this.currPlaneTitle"
                        :isEnabled="true"
                        :image="image0()"
                        :label="describeSprite(planeIndices.current, xOffset0, yOffset0)">
                    </SubDmd>
                    <OffsetControl
                        spriteName="this sprite"
                        @move-x="moveSprite0X"
                        @move-y="moveSprite0Y"
                        :xOffset="xOffset0"
                        :yOffset="yOffset0">
                    </OffsetControl>
                </div>
                <div>
                    <SubDmd
                        class="plane plane1"
                        :checkbox="this.blendPlaneLabel"
                        :image="blendImage()"
                        :label="describeSprite(planeIndices.blend, xOffset1, yOffset1)"
                        :isEnabled="this.doBlend"
                        :navBtns="true"
                        @next="goToNextBlendPlane()"
                        @prev="goToPrevBlendPlane()"
                        @enabled="setBlendStatus">
                    </SubDmd>
                    <OffsetControl
                        spriteName="the blend sprite"
                        @move-x="moveSprite1X"
                        @move-y="moveSprite1Y"
                        :xOffset="xOffset1"
                        :yOffset="yOffset1">
                    </OffsetControl>
                </div>
            </div>
        </div>
        <ModalFooter>
            <ExportSection @export-main="exportCurrentSprite(0)" @export-blend="exportCurrentSprite(1)" @export-blended="exportBlended()" :options="options" :single="singleButton">
                <StandardButton v-if="exportOption == asepriteOption" @click="exportTable()" size="small" class="btn">Export whole table</StandardButton>
                <p v-if="exportError" class="export-error" role="alert">{{ exportError }}</p>
            </ExportSection>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import ExportSection from '../ExportSection.vue';
import StandardButton from '../buttons/StandardButton.vue';
import MainDmd from '../../dmd/MainDmd.vue';
import SubDmd from '../../dmd/SubDmd.vue';
import OffsetControl from '../../ui/OffsetControl.vue';
import { spriteName, toHex } from '../../../helpers/formatting.js';
import { stepInList } from '../../../helpers/stepping.js';
import { storeToRefs } from 'pinia';
import store from "../../../stores/store.js";
import { imageInfoText } from '../../../helpers/imageInfo.js';
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);
// The place of 'Aseprite file' in the list of export formats
const ASEPRITE_OPTION = 4;
const PNG_OPTION = 0;

export default {
    name: 'SpriteModal',
    components: { 
        BaseModal,
        ModalHeader,
        ModalFooter,
        ExportSection,
        MainDmd,
        SubDmd,
        OffsetControl,
        StandardButton
    },
    setup() {
        const { exportOption, settings } = storeToRefs(MainStore);
        return {
            exportOption,
            settings
        }
    },
    data() {
        // fetch the selected export option and create an object to pass the data for the selector
        const options = new Array();
        const labels = [
            'PNG image from render',
            'Monochrome BMP image',
            'Monochrome BMP image (inverted)',
            'Raw byte array',
            'Aseprite file'
        ]
        for(let i=0;i<labels.length;i++) {
            const selected = (i == this.exportOption);
            options.push({value:i,label:labels[i],selected:selected})
        }

        return {
            doBlend: false,
            offset: 0,
            blendOffset: 1,
            xOffset0: -1,
            yOffset0: -1,
            xOffset1: -1,
            yOffset1: -1,
            prevTable: -1,
            options,
            asepriteOption: ASEPRITE_OPTION,
            exportError: ''
        }
    },
    props: {
        show: Boolean,
        index: Number,
        table: Number
    },
    computed: {
        planeIndices() {
            const currIndex = Math.max(this.index+this.offset,0);
            return {
                current: currIndex,
                blend: Math.max(currIndex+this.blendOffset,0),
            }
        },
        currPlaneTitle() {
            return `This sprite, index ${this.planeIndices.current}`;
        },
        blendPlaneLabel() {
            return `Blend with index ${this.planeIndices.blend}`;
        },
        // One export button instead of one per plane: PNG always saves
        // the render (what the display shows), and Aseprite saves the
        // blended sprites while "Blend with" is checked
        singleButton() {
            if(this.exportOption == PNG_OPTION) {
                return 'Export render';
            }
            return this.doBlend && this.exportOption == ASEPRITE_OPTION ? 'Export blended planes' : '';
        },
        title() {
            return `Image ${toHex(MainStore.getSpriteAt(this.table,this.planeIndices.current).address,6)}`;
        }
    },
    methods: {
        // Where the image is and how many bytes it takes, and before the
        // changes if it has been changed (phase F.4)
        infoText() {
            return imageInfoText(MainStore.imageInfo(this.planeIndices.current, this.table));
        },
        // Descriptions of the images for screen readers:
        // "Sprite 0x41 (A), table 3, 8 × 10 pixels, placed at x 60, y 11"
        describeSprite(index, x, y) {
            const sprite = MainStore.getSpriteAt(this.table, index);
            return `${spriteName(index, this.table, MainStore.fontInfo(this.table) ? MainStore.characterName(index) : "")}, ${sprite.width} × ${sprite.height} pixels, placed at x ${x}, y ${y}`;
        },
        mainDescription() {
            let description = this.describeSprite(this.planeIndices.current, this.xOffset0, this.yOffset0);
            if(this.doBlend) {
                description += `, blended with ${this.describeSprite(this.planeIndices.blend, this.xOffset1, this.yOffset1)}`;
            }
            return description;
        },
        // The arrow keys (see BaseModal): -1 or 1, or -2 or 2 with Shift
        step(steps) {
            ({ '-2': this.goP2, '-1': this.goPrev, '1': this.goNext, '2': this.goN2 })[steps]();
        },
        image0() {
            const indices = this.planeIndices;
            const sprite = MainStore.getSpriteAt(this.table,indices.current);
            // when the offset values of the main frame are init (-1), compute a center position and use as offset value:
            if(this.xOffset0 == -1 && this.yOffset0 == -1) {
                this.xOffset0 = Math.floor((128-sprite.width)/2);
                this.yOffset0 = Math.floor((32-sprite.height)/2);
            }
            // position the sprite in a full frame at the offset position
            return MainStore.getSpriteAsFullFrame(sprite,this.xOffset0,this.yOffset0).planes[0];
        },
        image1() {
            if(this.doBlend) {
                return this.blendImage();
            }
            return this.image0();
        },
        blendImage() {
            const indices = this.planeIndices;
            const sprite = MainStore.getSpriteAt(this.table,indices.blend);
            // when the offset values of the blend frame are init (-1), compute a center position and use as offset value:
            if(this.xOffset1 == -1 && this.yOffset1 == -1) {
                this.xOffset1 = Math.floor((128-sprite.width)/2);
                this.yOffset1 = Math.floor((32-sprite.height)/2);
            }
            // position the sprite in a full frame at the offset position
            return MainStore.getSpriteAsFullFrame(sprite,this.xOffset1,this.yOffset1).planes[0];
        },
        setBlendStatus(state) {
            if(state == true) {
                this.doBlend = true;
            } else if(state == false) {
                this.doBlend = false;
            }
        },
        goToNextBlendPlane() {
            this.blendOffset = this.spriteAfter(this.planeIndices.blend, 1) - this.planeIndices.current;
        },
        goToPrevBlendPlane() {
            this.blendOffset = this.spriteAfter(this.planeIndices.blend, -1) - this.planeIndices.current;
        },
        goTo(index) {
            this.offset = index - this.index;
            this.setInitValues();
        },
        goNext() {
            this.goTo(this.spriteAfter(this.planeIndices.current, 1));
        },
        goPrev() {
            this.goTo(this.spriteAfter(this.planeIndices.current, -1));
        },
        goN2() {
            this.goTo(this.spriteAfter(this.planeIndices.current, 2));
        },
        goP2() {
            this.goTo(this.spriteAfter(this.planeIndices.current, -2));
        },
        // The sprite of the table so many steps away, or the first or the last
        spriteAfter(index, steps) {
            return stepInList(MainStore.spriteTableMap?.[this.table] ?? [], index, steps);
        },
        moveSprite0X(amount) {
            this.xOffset0 += amount;
        },
        moveSprite0Y(amount) {
            this.yOffset0 += amount;
        },
        moveSprite1X(amount) {
            this.xOffset1 += amount;
        },
        moveSprite1Y(amount) {
            this.yOffset1 += amount;
        },
        setInitValues() {
            // reset the values
            this.blendOffset = this.spriteAfter(this.planeIndices.current, 1) - this.planeIndices.current;
            // only reset the offset if we entered a new table, otherwise we want to 
            // keep the offset so we quickly may step through animations:
            if (this.table != this.prevTable) {
                this.xOffset0 = -1;
                this.yOffset0 = -1;
                this.xOffset1 = -1;
                this.yOffset1 = -1;
            }
        },
        // One glyph or the whole table as an Aseprite file, each glyph in
        // its own size
        async exportAseprite(indices, suffix) {
            this.exportError = '';
            try {
                await MainStore.saveAseprite(await MainStore.asepriteFont(this.table, indices), suffix);
            } catch(error) {
                this.exportError = error.message;
            }
        },
        // The window as shown: both sprites where they are placed, in four
        // shades (Aseprite), or the display (PNG)
        async exportBlended() {
            if(this.exportOption != ASEPRITE_OPTION) {
                this.$refs.main.downloadPng();
                return;
            }
            this.exportError = '';
            const indices = this.planeIndices;
            try {
                const sprite = await MainStore.asepriteSpriteView({
                    table: this.table, index: indices.current, x: this.xOffset0, y: this.yOffset0,
                    blendIndex: indices.blend, blendX: this.xOffset1, blendY: this.yOffset1,
                });
                await MainStore.saveAseprite(sprite, `table-${this.table}-sprite-${indices.current}-${indices.blend}`);
            } catch(error) {
                this.exportError = error.message;
            }
        },
        exportTable() {
            this.exportAseprite(undefined, `table-${this.table}`);
        },
        exportCurrentSprite(planeToExport) {
            let index = this.planeIndices.current;
            if(planeToExport == 1) {
                index = this.planeIndices.blend;
            }
            if(this.exportOption == ASEPRITE_OPTION) {
                this.exportAseprite([index], `table-${this.table}-sprite-${index}`);
                return;
            }
            if(this.exportOption == 3) { // raw data array export
                const dataString =  MainStore.exportAsDataArray(MainStore.getSpriteAt(this.table,index).planes[0]);
                let link = document.createElement("a");
                link.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(dataString);
                const filename = "plane"+index+".txt";
                link.download = filename;
                link.style.display = "none";
                document.body.appendChild(link);
                link.click();
                link.parentNode.removeChild(link);
            } else if(this.exportOption == 1 || this.exportOption == 2) { // bitmap export
                let inverted = false;
                if(this.exportOption == 2) {
                    inverted = true;
                }
                let xOffset = this.xOffset0;
                let yOffset = this.yOffset0;
                if(planeToExport == 1) {
                    xOffset = this.xOffset1;
                    yOffset = this.yOffset1;
                }
                const sprite = MainStore.getSpriteAt(this.table,index);
                // For some reason, the bmp export only works with a few sprites in their native size
                // and i have note been able to figure out why, it might be som discrepancy in the
                // declared size of the sprites and their actual size. Or something else.
                // Anyway, as aworkaroud all sprites are now exported as full frame bmps.
                const image = MainStore.getSpriteAsFullFrame(sprite,xOffset,yOffset).planes[0];
                let bmp = MainStore.exportAs1bitBmp(image,inverted,128,32);
                let link = document.createElement("a");
                link.href = 'data:image/bmp;base64,' + bmp;
                const filename = "plane"+index+".bmp";
                link.download = filename;
                link.style.display = "none";
                document.body.appendChild(link);
                link.click();
                link.parentNode.removeChild(link);
            }
        }
    },
    updated() {
        this.offset = 0;
        this.exportError = '';
        this.setInitValues();
        this.prevTable = this.table; // flag to see if a new table was entered
    }
}
</script>

<style scoped>
.export-error {
    margin-left: var(--space-md);
}
.sub-dmds {
    margin-top: var(--space-md);
    display: grid;
    gap: var(--space-md);
    grid-template-columns: 1fr 1fr;
}
.plane {
    justify-self: left;
}
.modal-body {
    margin: 0 var(--space-md);
}
.image-info {
    margin-top: var(--space-xs);
    color: var(--grey9);
}
</style>