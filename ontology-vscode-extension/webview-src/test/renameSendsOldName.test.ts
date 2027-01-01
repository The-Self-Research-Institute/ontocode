import { beforeEach, describe, expect, it, vi } from "vitest";
import { ontologyMutationService } from "../services/ontologyMutationService";
import { saveIriAndLabel } from "../utils/saveIriAndLabel";
import apiClient from "../services/apiClient";

const item = { id: "http://ex.org/a#Heart", label: "Coeur", children: [] };
const moved = "http://ex.org/a#Heart2";

describe("renaming from the details panel", () => {
  const onUpdate = vi.fn();
  const renameEntity = vi.spyOn(ontologyMutationService, "renameEntity");
  const updateClassLabel = vi.spyOn(ontologyMutationService, "updateClassLabel");
  const save = (newIRI: string, newLabel: string) =>
    saveIriAndLabel({ projectId: "p", item, newIRI, newLabel, userId: "u", username: "User", onUpdate });

  beforeEach(() => {
    vi.clearAllMocks();
    renameEntity.mockResolvedValue(undefined);
    updateClassLabel.mockResolvedValue(undefined);
  });

  it("sends the name that was on screen together with the new one", async () => {
    await save(item.id, "Coeur entier");
    expect(updateClassLabel).toHaveBeenCalledWith("p", item.id, "Coeur entier", "u", "User", "Coeur");
    expect(renameEntity).not.toHaveBeenCalled();
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: item.id, label: "Coeur entier" }), true, undefined);
  });

  it("leaves the names alone when only the address changes", async () => {
    await save(moved, "Coeur");
    expect(renameEntity).toHaveBeenCalledWith("p", item.id, moved, "u", "User");
    expect(updateClassLabel).not.toHaveBeenCalled();
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: moved, label: "Coeur" }), true, item.id);
  });

  it("shows the end of the new address for something that has no name", async () => {
    const show = (annotations: object) =>
      saveIriAndLabel({ projectId: "p", item: { id: item.id, label: "Heart", annotations }, newIRI: moved, newLabel: "Heart", onUpdate });
    await show({});
    await show({ "http://www.w3.org/2000/01/rdf-schema#label": "Heart" });
    expect(updateClassLabel).not.toHaveBeenCalled();
    expect(onUpdate.mock.calls.map(([shown]) => shown.label)).toEqual(["Heart2", "Heart"]);
  });

  it("does nothing when nothing changed", async () => {
    await save(item.id, "Coeur");
    expect(updateClassLabel).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("passes a refusal on and keeps the old name on screen", async () => {
    updateClassLabel.mockRejectedValue(new Error("nothing was saved"));
    await expect(save(item.id, "Coeur entier")).rejects.toThrow("nothing was saved");
    expect(onUpdate).not.toHaveBeenCalled();
    await expect(save(moved, "Coeur entier")).rejects.toThrow("nothing was saved");
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: moved, label: "Coeur" }), true, item.id);
  });

  it("puts the old name in the request to the server", async () => {
    updateClassLabel.mockRestore();
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ changed: true });
    await ontologyMutationService.updateClassLabel("p", item.id, "Coeur entier", "u", "User", "Coeur");
    expect(post.mock.calls[0][1]).toMatchObject({ ops: [{ type: "updateClassLabel", iri: item.id, label: "Coeur entier", oldValue: "Coeur" }] });
  });
});
