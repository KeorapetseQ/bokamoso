"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { leaveSquad } from "../actions";

export function LeaveSquadButton({ squadId, squadName }: { squadId: string; squadName: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full text-muted-foreground">
          Leave squad
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Leave {squadName}?</DialogTitle>
          <DialogDescription>
            Your personal streak stays. You can rejoin later with an invite code.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Stay</Button>
          </DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => start(() => leaveSquad(squadId))}>
            {pending ? "Leaving…" : "Leave squad"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
