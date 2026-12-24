<template>
    <BaseModal :show="show" label="Important!">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="false"
            title="Important!">
        </ModalHeader>
        <div class="modal-body">
            <p class="body-sm">This software lets you view and edit the contents of certain pinball machine ROM images. <span class="highlight">You need to have the right to use the ROM image that you load.</span> This project does not provide ROM images and can't help you find them.</p>
            <p class="body-sm"><span class="highlight">It is up to you to determine if you can use this software without violating any agreement or law.</span> For example, you may have accepted an agreement when you obtained the ROM image, or the manual that came with your pinball machine may contain terms that apply to you.</p>
            <p class="body-sm"><span class="highlight">The contents of a ROM image are copyrighted material.</span> This includes its images, texts, sounds and program code. Treat what you export as you would treat a photograph that belongs to somebody else: do not publish it, for example on a web page or an auction page, and do not use it commercially, unless you have permission from the copyright holder. Do not distribute ROM images, whether they are modified or not.</p>
            <p class="body-sm">Some games also contain private images of the designers' family members and loved ones. Please respect their privacy and do not copy or publish these images.</p>
            <p class="body-sm"><span class="highlight">Modifying a ROM image can cause serious damage to your pinball machine.</span> For example, if you change a value that happens to control how long a flasher is energized, the flasher bulb may burn out. You use modified ROM images at your own risk.</p>
            <p class="body-sm">This is an independent project. <span class="highlight">It is not affiliated with, endorsed by or sponsored by the copyright or trademark holders of the games.</span> Names of games and companies are only used to describe what the software works with, and trademarks belong to their respective owners.</p>
            <p class="body-sm">By clicking "I understand and agree" you confirm that you have read this text and that you take responsibility for how you use this software. Click "I do not agree" if you feel that using it is legally, morally or ethically wrong.</p>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton @click="this.$emit('agree');" size="small" class="agree-btn">I understand and agree</StandardButton>
                <StandardButton @click="this.$emit('disagree');" size="small">I do not agree</StandardButton>
            </div>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';


export default {
    name: 'SpriteModal',
    components: { 
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        show: Boolean
    }
}
</script>

<style scoped>
.modal-body p {
    margin-left: auto;
    margin-right: auto;
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: center;
}
.highlight {
    color: var(--accent);
}
.agree-btn {
    margin-right: var(--space-md);
}

</style>