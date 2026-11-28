package app.daylist.personal;

import static org.junit.Assert.*;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.json.*;
import org.junit.Test;

/** Written, not executed. Synthetic file injection exercises parsing, not the system picker. */
public class AttachmentsFlowTest extends AssistantFlowTest {
    private void startAttachments()throws Exception{
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]","synthetic-attachments-key");click(".checkbox-setting input");button("保存设置");saved();button("助手");
        js("document.querySelector('.chat-mode-panel input').click();return true;");waitFor("!document.querySelector('.chat-mode-panel input').checked && !document.querySelector('.chat-mode-panel input').disabled");
    }
    private void attach(String fileExpression,boolean image)throws Exception{
        js("const input=document.querySelector('input[aria-label=\""+(image?"选择图片文件":"选择文档文件")+"\"]');const dt=new DataTransfer();dt.items.add("+fileExpression+");input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
        waitFor("!document.querySelector('.attachment-status[role=status]')");
    }
    private void selectFirstConversation()throws Exception{button("历史对话");waitFor("!!document.querySelector('.conversation-select')");click(".conversation-select");waitFor("!document.querySelector('.conversation-sheet')");}
    @Test public void attachmentImagePreviewSendAndHistoryRetainContent()throws Exception{
        startAttachments();String before=database().toString();service("return window.assistantReply('只解释图片，没有改动。');");
        click("button[aria-label='添加图片或附件']");waitFor("!!document.querySelector('.attachment-menu')");assertTrue(js("return document.querySelector('.attachment-menu').textContent;").toString().contains("DOCX"));click(".attachment-menu .sheet-header button");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());
        attach("(()=>{const canvas=document.createElement('canvas');canvas.width=240;canvas.height=140;const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,240,140);c.fillStyle='#000';c.font='24px sans-serif';c.fillText('28.00',20,60);const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0));return new File([bytes],'receipt.png',{type:'image/png'});})()",true);
        waitFor("!!document.querySelector('.chat-sheet>.attachment-list .attachment-chip')");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());
        click("button[aria-label='预览附件：receipt.png']");waitFor("!!document.querySelector('.attachment-preview-sheet img')");click(".attachment-preview-sheet .sheet-header button");
        tutoringChat("仅解读这张收据",false);assertEquals(before,database().toString());assertEquals(Boolean.TRUE,js("return window.assistantRequests.at(-1).messages.some(m=>Array.isArray(m.content)&&m.content.some(p=>p.type==='image_url'&&p.image_url.url.startsWith('data:image/jpeg;base64,')));"));
        assertFalse(chatHistoryText().contains("base64"));assertEquals(Boolean.TRUE,js("return !document.querySelector('.chat-sheet>.attachment-list') && !!document.querySelector('.chat-entry.user .attachment-list');"));screenshot("assistant-attachment-sent");
        closeChat();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");button("助手");selectFirstConversation();service("return window.assistantReply('继续解读同一张图片。');");tutoringChat("继续解释",false);
        assertEquals(Boolean.TRUE,js("return JSON.stringify(window.assistantRequests.at(-1)).includes('data:image/jpeg;base64,');"));assertEquals(before,database().toString());
    }
    @Test public void attachmentLocalFailuresKeepComposerAndDoNotCallApi()throws Exception{
        startAttachments();service("return window.assistantReply('已读文字。');");attach("new File(['待核对的原始内容'],'notes.txt',{type:'text/plain'})",false);waitFor("!!document.querySelector('.attachment-chip')");
        js("window.attachmentNative=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){if(p==='Filesystem'&&m==='readFile'&&o.path.startsWith('chat-attachments/'))return Promise.reject(Error('synthetic local read failure'));return window.attachmentNative.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='对助手说']","请解读内容");click("button[aria-label='发送给助手']");waitFor("document.querySelector('.attachment-status[role=alert]')?.textContent.includes('尚未发送')");
        assertEquals("请解读内容",js("return document.querySelector('.chat-composer textarea').value;"));assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());
        js("window.Capacitor.nativePromise=function(p,m,o){if(p==='DocumentStore'&&m==='write'&&String(o.name).startsWith('chat/'))return Promise.reject(Error('synthetic history full'));return window.attachmentNative.call(this,p,m,o);};return true;");
        click("button[aria-label='发送给助手']");waitFor("document.querySelector('.attachment-status[role=alert]')?.textContent.includes('synthetic history full')");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());
        js("window.Capacitor.nativePromise=window.attachmentNative;return true;");tutoringChat("请解读内容",false);assertEquals(1,((Number)js("return window.assistantRequests.length;")).intValue());assertTrue(js("return JSON.stringify(window.assistantRequests[0]);").toString().contains("待核对的原始内容"));
    }
    private String docx()throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(ZipOutputStream zip=new ZipOutputStream(bytes)){
            zip.putNextEntry(new ZipEntry("word/document.xml"));zip.write(("<?xml version=\"1.0\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>明天复习电路；应收110元尚未到账。</w:t></w:r></w:p></w:body></w:document>").getBytes(StandardCharsets.UTF_8));zip.closeEntry();
            zip.putNextEntry(new ZipEntry("[Content_Types].xml"));zip.write(("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>").getBytes(StandardCharsets.UTF_8));zip.closeEntry();
        }return Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP);
    }
    private String pdf(){return pdf("BT /F1 12 Tf 20 120 Td (Attachment PDF sample: study circuits tomorrow.) Tj ET");}
    private String pdf(String text){
        String[] objects={"<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+text.length()+" >>\nstream\n"+text+"\nendstream"};
        StringBuilder out=new StringBuilder("%PDF-1.4\n");int[] offsets=new int[objects.length];for(int i=0;i<objects.length;i++){offsets[i]=out.length();out.append(i+1).append(" 0 obj\n").append(objects[i]).append("\nendobj\n");}
        int xref=out.length();out.append("xref\n0 6\n0000000000 65535 f \n");for(int offset:offsets)out.append(String.format(java.util.Locale.ROOT,"%010d 00000 n \n",offset));out.append("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n").append(xref).append("\n%%EOF\n");return Base64.encodeToString(out.toString().getBytes(StandardCharsets.US_ASCII),Base64.NO_WRAP);
    }
    @Test public void attachmentPdfAndWordBecomeReviewableDraftWithoutWriting()throws Exception{
        startAttachments();String before=database().toString();service("return window.assistantReply(JSON.stringify({rows:[{kind:'task',title:'复习电路',category:'学习'}],notes:['应收未到账，不记收入']}));");
        attach("new File([Uint8Array.from(atob("+JSONObject.quote(docx())+"),c=>c.charCodeAt(0))],'课程.docx')",false);waitFor("document.querySelectorAll('.attachment-chip').length===1");
        attach("new File([Uint8Array.from(atob("+JSONObject.quote(pdf())+"),c=>c.charCodeAt(0))],'计划.pdf',{type:'application/pdf'})",false);waitFor("document.querySelectorAll('.attachment-chip').length===2");
        button("整理草稿");tutoringChat("整理附件里要做的事情",false);waitFor("!!document.querySelector('.draft-card')");assertEquals(before,database().toString());
        assertEquals(Boolean.TRUE,js("const r=window.assistantRequests.at(-1),s=JSON.stringify(r);return !r.tools&&s.includes('应收110元尚未到账')&&s.includes('study circuits tomorrow');"));screenshot("assistant-documents-draft");
    }
    @Test public void scannedPdfRendersPreviewOffline()throws Exception{
        startAttachments();String before=database().toString();service("throw Error('No API expected for preview');");attach("new File([Uint8Array.from(atob("+JSONObject.quote(pdf("0.2 0.3 0.4 rg 10 10 200 120 re f"))+"),c=>c.charCodeAt(0))],'扫描页.pdf',{type:'application/pdf'})",false);waitFor("document.querySelector('.attachment-chip')!==null");click(".attachment-preview-button");waitFor("document.querySelector('.attachment-preview-sheet img')?.naturalWidth>0");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());assertEquals(before,database().toString());screenshot("scanned-pdf-local-preview");
    }
}
