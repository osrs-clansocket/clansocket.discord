export interface ExecutorContext {
    bridge: any;
    diff: any;
    refMap: any;
    ops: any[];
    errors: any[];
    run: (label: string, verbModule: any, flags: any) => Promise<any>;
}
