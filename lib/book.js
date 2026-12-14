// Reading positions follow the same prefix markers as the journal. Chapters use public message text only.
export function readSettings(raw={}) {
    const r=raw??{};
    const valid=x=>x && Number.isInteger(x.index) && x.index>=-1 && typeof x.hash==='string';
    return {
        page:valid(r.page)?r.page:null,
        marks:Array.isArray(r.marks)?r.marks.filter(valid).slice(-200):[],
        ahead:[-1,0,1,3,5].includes(r.ahead)?r.ahead:-1,
        tone:['day','leaf','night'].includes(r.tone)?r.tone:'day',
        font:r.font==='sans'?'sans':'serif',
        size:[16,18,20,22,24,28].includes(r.size)?r.size:20,
        height:[1.6,1.9,2.2].includes(r.height)?r.height:1.9,
        speed:[12,22,36,56].includes(r.speed)?r.speed:22,
        chapter:[5,10,20,40].includes(r.chapter)?r.chapter:10,
    };
}
export function unread(chat,chain,reading) {
    const pos=reading.page;
    const start=pos && chain[pos.index]===pos.hash?pos.index:-1;
    let count=0;
    for (let i=start+1;i<chat.length;i++) {
        const row=chat[i];
        if (!row.is_user && !row.is_system && row.extra?.type!=='comment' && !row.extra?.tool_invocations) count++;
    }
    return count;
}
export function chapters(rows,span=10) {
    let turns=0;
    const out=[];
    for (const row of rows) {
        if (!row.body.trim()) continue;
        if (!out.length || (row.player && turns>=span)) {
            out.push({title:'第 '+(out.length+1)+' 章',rows:[]});
            turns=0;
        }
        if (row.player) turns++;
        out.at(-1).rows.push(row);
    }
    return out;
}
const xml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const md=s=>s.replace(/[\\`*_[\]<>#!|~]/g,'\\$&');
export function plainBook(title,sections,markdown=false) {
    const word=markdown?md:s=>s;
    const content=sections.map(c=>(markdown?'## ':'')+word(c.title)+'\n\n'+
        c.rows.map(r=>word(r.body)).join('\n\n')).join('\n\n');
    return (markdown?'# ':'')+word(title)+'\n\n'+content+'\n';
}

// EPUB 3. The mimetype entry is the first local header and is stored without compression or extra fields.
const encode=s=>new TextEncoder().encode(s);
const table=Uint32Array.from({length:256},(_,i)=>{
    let c=i;
    for (let j=0;j<8;j++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    return c>>>0;
});
function crc32(bytes) {
    let n=0xffffffff;
    for(const b of bytes) n=table[(n^b)&255]^(n>>>8);
    return (n^0xffffffff)>>>0;
}
const u16=n=>[n&255,(n>>>8)&255];
const u32=n=>[...u16(n),...u16(n>>>16)];
function zip(files) {
    const chunks=[],directory=[];
    let offset=0,size=0;
    for (const [name,body] of files) {
        const path=encode(name),data=encode(body);
        const shared=[...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(0x5821),...u32(crc32(data)),
            ...u32(data.length),...u32(data.length),...u16(path.length),...u16(0)];
        const local=Uint8Array.from([...u32(0x04034b50),...shared,...path]);
        const central=Uint8Array.from([...u32(0x02014b50),...u16(20),...shared,...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...path]);
        chunks.push(local,data);directory.push(central);
        offset+=local.length+data.length;size+=central.length;
    }
    const end=Uint8Array.from([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(size),...u32(offset),...u16(0)]);
    return new Blob([...chunks,...directory,end],{type:'application/epub+zip'});
}
export function epub(title,sections,identifier) {
    if (!sections.length) throw new Error('还没有能导出的正文');
    const now=new Date().toISOString().replace(/\.\d+Z$/,'Z');
    const header='<?xml version="1.0" encoding="UTF-8"?>';
    const html=(heading,body)=>header+`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN"><head><title>${xml(heading)}</title></head><body>${body}</body></html>`;
    const meta=`<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${xml(identifier)}</dc:identifier><dc:title>${xml(title)}</dc:title><dc:language>zh-CN</dc:language><meta property="dcterms:modified">${now}</meta></metadata>`;
    const manifest=sections.map((_,i)=>`<item id="ch${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join('');
    const spine=sections.map((_,i)=>`<itemref idref="ch${i}"/>`).join('');
    const toc=sections.map((c,i)=>`<li><a href="ch${i}.xhtml">${xml(c.title)}</a></li>`).join('');
    const files=[
        ['mimetype','application/epub+zip'],
        ['META-INF/container.xml',header+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
        ['book.opf',header+`<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">${meta}<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest}</manifest><spine>${spine}</spine></package>`],
        ['nav.xhtml',html(title,`<nav epub:type="toc"><h1>${xml(title)}</h1><ol>${toc}</ol></nav>`)],
        ...sections.map((c,i)=>['ch'+i+'.xhtml',html(c.title,'<h1>'+xml(c.title)+'</h1>'+
            c.rows.map(r=>'<p>'+xml(r.body).replace(/\n/g,'<br/>')+'</p>').join(''))]),
    ];
    return zip(files);
}
