/**
 * Thrown by every edit made through a `PremiseEngine` whose premise is no
 * longer part of its argument (its `detached` property is `true`). Nothing
 * changes. Call `getPremise` on the argument for the premise's current
 * object, if it still has one.
 */
export class DetachedPremiseError extends Error {
    public readonly premiseId: string

    constructor(premiseId: string) {
        super(
            `Premise "${premiseId}" is no longer part of its argument (its detached property is true): it was removed and can no longer be changed.`
        )
        this.name = "DetachedPremiseError"
        this.premiseId = premiseId
    }
}
