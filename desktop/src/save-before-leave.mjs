export async function saveBeforeLeave({bodyDirty,relationsDirty,saveBody,saveRelations,afterSave}) {
 if(bodyDirty&&!await saveBody())return false;
 if(relationsDirty&&!await saveRelations())return false;
 afterSave?.();
 return true;
}
