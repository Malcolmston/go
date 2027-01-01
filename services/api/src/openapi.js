const descriptions = {
  packages:'Propose a new Go package or library listing.',
  versions:'Propose a new package release (version required).',
  patches:'Propose a package upgrade or maintenance patch.',
  fixes:'Request or propose a code fix, optionally linked to MyCVE issue tags and GitHub issues. Private, moderated metadata.'
};
const text = (maxLength) => ({type:'string',minLength:1,maxLength});
const optional = (type,maxLength) => ({type:[type,'null'],maxLength});
const security = [{bearerAuth:[]}];
const ref = (name) => ({$ref:'#/components/schemas/'+name});
function content(schema){ return {'application/json':{schema}}; }
function result(schema,description){ return {description,content:content(schema)}; }
function errors(...statuses){ return Object.fromEntries(statuses.map(status=>[status,result(ref('Error'),'Request could not be completed')])); }
const idParam = {name:'id',in:'path',required:true,schema:{type:'string',format:'uuid'}};
const reviewParam = {name:'review',in:'query',description:'Set to 1 to use reviewer scope for cross-owner results.',schema:{type:'string',enum:['1']}};
const queryParams = [
  {name:'q',in:'query',schema:{type:'string',maxLength:240}},
  {name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:25}},
  {name:'offset',in:'query',schema:{type:'integer',minimum:0,maximum:10000,default:0}},
  {name:'state',in:'query',schema:{type:'string',enum:['pending','approved','rejected','withdrawn']}},
  reviewParam
];
const etag = {name:'If-Match',in:'header',schema:{type:'string'},description:'Optional current ETag; stale revisions return 412.'};
export function renderOpenAPI(){
  const schemas = {
    Submission:{type:'object',properties:{
      id:{type:'string',format:'uuid'},kind:{type:'string',enum:Object.keys(descriptions)},ownerId:{type:'string'},
      title:text(160),package:text(240),summary:text(2000),version:optional('string',100),sourceURL:optional('string',2048),
      issueURL:optional('string',2048),patchURL:optional('string',2048),
      cveTags:{type:'array',maxItems:10,items:text(64)},mode:{type:['string','null'],enum:['request','propose',null]},
      state:{type:'string',enum:['pending','approved','rejected','withdrawn']},reviewerNote:optional('string',1000),revision:{type:'integer'},
      createdAt:{type:'string',format:'date-time'},updatedAt:{type:'string',format:'date-time'}
    }},
    SubmissionList:{type:'object',properties:{items:{type:'array',items:ref('Submission')},total:{type:'integer'},limit:{type:'integer'},offset:{type:'integer'}}},
    Error:{type:'object',properties:{error:{type:'object',properties:{code:{type:'string'},message:{type:'string'}}}}},
    Review:{type:'object',additionalProperties:false,required:['state'],properties:{state:{enum:['approved','rejected']},reviewerNote:text(1000)}}
  };
  const paths = {
    '/health':{get:{summary:'Service health',responses:{200:{description:'Worker responding'}}}},
    '/v1/auth/me':{get:{security,summary:'Inspect the authenticated principal and scopes',responses:{
      200:result({type:'object',properties:{id:{type:'string'},scopes:{type:'array',items:{enum:['submissions:read','submissions:write','submissions:review']}}}},'Authenticated principal'),...errors(401)
    }}}
  };
  const publicText=(maxLength)=>({type:['string','null'],maxLength});
  schemas.CatalogLibrary={type:'object',properties:{id:text(64),name:text(160),packageCount:{type:'integer'},symbolCount:{type:'integer'},parityAfter:publicText(64)}};
  schemas.CatalogPackage={type:'object',properties:{id:text(300),importPath:text(300),name:text(120),library:text(64),synopsis:publicText(600),symbolCount:{type:'integer'}}};
  schemas.CatalogDoc={type:'object',properties:{id:text(300),name:text(120),kind:text(32),packageImportPath:text(300),library:text(64),signature:publicText(300),doc:publicText(600),anchor:publicText(200),score:{type:'number'}}};
  const catalogList=(name)=>({type:'object',properties:{items:{type:'array',items:ref(name)},total:{type:'integer',description:'Number of results returned; not an exhaustive catalog count.'},limit:{type:'integer'}}});
  const catalogQ=(required)=>({name:'q',in:'query',required,schema:text(240)});
  const catalogLimit=(maximum,defaultValue)=>({name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum,default:defaultValue}});
  paths['/v1/catalog/libraries']={get:{summary:'List public library metadata',responses:{200:result(catalogList('CatalogLibrary'),'Public libraries'),...errors(400,429,502,503)}}};
  paths['/v1/catalog/packages']={get:{summary:'Search public package metadata',parameters:[catalogQ(false),{name:'library',in:'query',schema:text(64)},catalogLimit(100,50)],responses:{200:result(catalogList('CatalogPackage'),'Public packages'),...errors(400,429,502,503)}}};
  paths['/v1/catalog/package']={get:{summary:'Get a public package by import path',parameters:[{name:'id',in:'query',required:true,schema:text(300)}],responses:{200:result(ref('CatalogPackage'),'Public package'),...errors(400,404,429,502,503)}}};
  paths['/v1/catalog/docs']={get:{summary:'Find public documentation symbols',parameters:[catalogQ(true),catalogLimit(50,20)],responses:{200:result(catalogList('CatalogDoc'),'Public documentation snippets'),...errors(400,429,502,503)}}};
  for(const [kind,description] of Object.entries(descriptions)){
    const schemaName = kind[0].toUpperCase()+kind.slice(1)+'Input';
    const fields = {title:text(160),package:text(240),summary:text(2000),version:optional('string',100),
      sourceURL:optional('string',2048),issueURL:optional('string',2048),patchURL:optional('string',2048)};
    const required = ['title','package','summary'];
    if(kind==='versions'){fields.version=text(100);required.push('version');}
    if(kind==='fixes'){fields.cveTags={type:['array','null'],maxItems:10,items:text(64)};fields.mode={type:['string','null'],enum:['request','propose',null]};}
    schemas[schemaName] = {type:'object',required,additionalProperties:false,properties:fields};
    schemas[schemaName+'Patch'] = {type:'object',minProperties:1,additionalProperties:false,properties:fields};
    const base='/v1/'+kind;
    const listResponse={200:result(ref('SubmissionList'),'Submission records'),...errors(400,401,403)};
    const itemResponse={200:result(ref('Submission'),'Submission record'),...errors(400,401,403,404,409,412)};
    paths[base] = {
      get:{security,summary:'List '+kind+' submissions',description:'Requires submissions:read. Owner-only by default.',parameters:queryParams,responses:listResponse},
      post:{security,summary:'Create '+kind+' submission',description:description+' Requires submissions:write. Does not modify live packages.',requestBody:{required:true,content:content(ref(schemaName))},responses:{201:result(ref('Submission'),'Pending submission created'),...errors(400,401,403,413,415)}}
    };
    paths[base+'/search']={get:{security,summary:'Search '+kind+' submissions',description:'Requires submissions:read.',parameters:queryParams.map(x=>x.name==='q'?{...x,required:true}:x),responses:listResponse}};
    paths[base+'/{id}']={
      parameters:[idParam],
      get:{security,summary:'Fetch a submission',description:'Requires submissions:read; owner-only by default.',parameters:[reviewParam],responses:itemResponse},
      put:{security,summary:'Replace pending submission content',description:'Requires submissions:write and ownership.',parameters:[etag],requestBody:{required:true,content:content(ref(schemaName))},responses:{...itemResponse,...errors(413,415)}},
      patch:{security,summary:'Update pending submission content',description:'Requires submissions:write and ownership.',parameters:[etag],requestBody:{required:true,content:content(ref(schemaName+'Patch'))},responses:{...itemResponse,...errors(413,415)}},
      delete:{security,summary:'Withdraw a pending submission',description:'Audit-preserving soft delete; requires submissions:write and ownership.',parameters:[etag],responses:{204:{description:'Withdrawn'},...errors(401,403,404,409,412)}}
    };
    paths[base+'/{id}/review']={parameters:[idParam],post:{security,summary:'Review a pending submission',description:'Requires submissions:review and a non-owner reviewer. Approval records a review decision only; never publishes or executes a submission.',parameters:[etag],requestBody:{required:true,content:content(ref('Review'))},responses:{...itemResponse,...errors(413,415)}}};
  }
  return {openapi:'3.1.0',info:{title:'GoPorted Contribution API',version:'1.0.0',description:'Standalone moderated contribution workflow; separate from website API routes.'},
    servers:[{url:'https://api.goported.com'}],paths,
    components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer'}},schemas}};
}
