// The same Publish command is available from the editor and the Scenes grid.
export async function exportProject(page){
  await page.keyboard.press('Control+p');
  await page.locator('#menu').getByText('Project Export',{exact:true}).click();
}
